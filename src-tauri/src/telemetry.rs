//! Read-only projection of the Star Citizen 5.0 telemetry protocol.
//! Field numbers: https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/api/
//! Only the fields used by the local overlay are decoded. No command RPCs.

use prost::Message;
use serde::Serialize;
use std::time::Duration;
use tokio::time::{timeout, timeout_at, Instant};
use tonic::{client::Grpc, metadata::AsciiMetadataValue, transport::Endpoint, Code, Request};
use tonic_prost::ProstCodec;
use zeroize::Zeroizing;

const SERVICE: &str = "http://127.0.0.1:2942";
const STREAM: &str = "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream";
const TIMEOUT: Duration = Duration::from_secs(5);
const FRONT_END: i32 = 1;
const IN_GAME: i32 = 3;

// The pause menu and front end are distinct from a missing actor or loading
// screen. Only confirmed menu frames should produce the compact HUD notice.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Update {
    Menu,
    Standby,
    Playing(Frame),
}

// Keep the presence signal out of the contract/location frame. The setting
// for triggering actions is not part of this API's telemetry stream.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Observation {
    pub update: Update,
    pub debug_info: Option<bool>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub(crate) struct Frame {
    pub contract: Option<Contract>,
    pub locations: Vec<Place>,
    pub destination: Option<Place>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Contract {
    pub id: String,
    pub title: String,
    pub giver: String,
    pub objective: String,
    pub completed: u32,
    pub total: u32,
    pub remaining_seconds: Option<i64>,
}

#[derive(Clone, PartialEq, Message, Serialize)]
pub(crate) struct Place {
    #[prost(string, tag = "1")]
    pub id: String,
    #[prost(string, tag = "2")]
    pub name: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum StreamError {
    Unauthenticated,
    Unavailable,
}

impl From<tonic::Status> for StreamError {
    fn from(status: tonic::Status) -> Self {
        // Never forward service errors, headers or message contents to the UI or logs.
        match status.code() {
            Code::Unauthenticated | Code::PermissionDenied => Self::Unauthenticated,
            _ => Self::Unavailable,
        }
    }
}

pub(crate) fn valid_passphrase(value: &str) -> bool {
    (1..=128).contains(&value.len())
        && !value.starts_with(' ')
        && !value.ends_with(' ')
        && value.bytes().all(|b| (b' '..=b'~').contains(&b))
}

pub(crate) async fn read_stream(
    passphrase: &str,
    on_frame: impl FnMut(Observation),
) -> Result<(), StreamError> {
    let endpoint = Endpoint::from_static(SERVICE);
    let stream = timeout(TIMEOUT, subscribe(endpoint, passphrase))
        .await
        .map_err(|_| StreamError::Unavailable)??;
    receive(stream, on_frame, TIMEOUT).await
}

async fn subscribe(
    endpoint: Endpoint,
    passphrase: &str,
) -> Result<tonic::Streaming<Packet>, StreamError> {
    if !valid_passphrase(passphrase) {
        return Err(StreamError::Unauthenticated);
    }
    let channel = endpoint
        .connect()
        .await
        .map_err(|_| StreamError::Unavailable)?;
    let mut client = Grpc::new(channel).max_decoding_message_size(64 * 1024);
    client.ready().await.map_err(|_| StreamError::Unavailable)?;

    let mut request = Request::new(());
    let mut header: AsciiMetadataValue = Zeroizing::new(format!("Bearer {passphrase}"))
        .parse()
        .map_err(|_| StreamError::Unauthenticated)?;
    header.set_sensitive(true);
    request.metadata_mut().insert("authorization", header);
    let response = client
        .server_streaming(
            request,
            STREAM.parse().expect("static gRPC method path"),
            ProstCodec::default(),
        )
        .await?;
    Ok(response.into_inner())
}

async fn receive(
    mut stream: tonic::Streaming<Packet>,
    mut on_frame: impl FnMut(Observation),
    stale_after: Duration,
) -> Result<(), StreamError> {
    let mut last_sequence = None;
    let mut deadline = Instant::now() + stale_after;
    let mut cache = ContractCache::default();
    loop {
        // Repeated packets do not extend the deadline, even if the socket stays open.
        let Some(packet) = timeout_at(deadline, stream.message())
            .await
            .map_err(|_| StreamError::Unavailable)??
        else {
            return Ok(());
        };
        let header = packet.header.ok_or(StreamError::Unavailable)?;
        if Instant::now() >= deadline || last_sequence.is_some_and(|last| header.sequence < last) {
            return Err(StreamError::Unavailable);
        }
        if last_sequence == Some(header.sequence) {
            continue;
        }
        last_sequence = Some(header.sequence);
        deadline = Instant::now() + stale_after;
        on_frame(Observation {
            debug_info: packet.game.as_ref().map(|g| g.debug.is_some()),
            update: cache.update(packet, header.clock_ms),
        });
    }
}

#[derive(Default)]
struct ContractCache {
    current: Option<(u32, Details)>,
}

impl ContractCache {
    fn update(&mut self, packet: Packet, now_ms: i64) -> Update {
        let menu = packet
            .game
            .as_ref()
            .is_some_and(|game| game.state == FRONT_END || (game.state == IN_GAME && game.paused));
        match self.project(packet, now_ms) {
            Some(data) => Update::Playing(data),
            None if menu => Update::Menu,
            None => Update::Standby,
        }
    }

    fn project(&mut self, packet: Packet, now_ms: i64) -> Option<Frame> {
        let actor = packet.actor.and_then(|actor| actor.state);
        let (Some(game), Some(actor)) = (packet.game.filter(|g| g.state == IN_GAME), actor) else {
            self.current = None;
            return None;
        };
        // Only the first packet of a revision (or a slightly later one) has details.
        // Hide the previous contract as soon as the revision changes.
        match actor.tracked.filter(|t| t.revision != 0) {
            None => self.current = None,
            Some(Tracking {
                revision,
                details: Some(details),
            }) => {
                self.current = Some((revision, details));
            }
            Some(pending) => {
                self.current = self
                    .current
                    .take()
                    .filter(|(rev, _)| *rev == pending.revision);
            }
        }
        if game.paused {
            return None;
        }
        let locations = actor.location.map(|l| l.hierarchy).unwrap_or_default();
        let destination = packet
            .vehicle
            .and_then(|v| v.state)
            .and_then(|s| s.travel)
            // Older senders can omit the state. Never reuse a target
            // while off, idle, cooling down or in an unknown future state.
            .filter(|t| matches!(t.state, 0 | 3 | 4))
            .and_then(|t| t.destination)
            .filter(|p| !p.id.trim().is_empty() || !p.name.trim().is_empty());
        Some(Frame {
            contract: self
                .current
                .as_ref()
                .map(|(_, details)| details.view(now_ms)),
            locations,
            destination,
        })
    }
}

impl Details {
    fn view(&self, now_ms: i64) -> Contract {
        Contract {
            id: self.id.clone(),
            title: self.title.clone(),
            giver: self.giver.clone(),
            objective: self
                .objective
                .as_ref()
                .map(|o| o.text.clone())
                .unwrap_or_default(),
            completed: self.completed,
            total: self.total,
            remaining_seconds: self
                .ends_ms
                .filter(|_| now_ms > 0)
                .map(|ends| ends.saturating_sub(now_ms).max(0).saturating_add(999) / 1000),
        }
    }
}

// Independently declared protobuf projection. In particular, actor name, balances,
// network diagnostics and other session fields never enter the serialized frame.
#[derive(Message)]
struct Packet {
    #[prost(message, optional, tag = "1")]
    header: Option<Header>,
    #[prost(message, optional, tag = "3")]
    vehicle: Option<Vehicle>,
    #[prost(message, optional, tag = "6")]
    actor: Option<Actor>,
    #[prost(message, optional, tag = "9")]
    game: Option<Game>,
}

#[derive(Clone, Copy, Message)]
struct Header {
    #[prost(uint64, tag = "1")]
    sequence: u64,
    #[prost(int64, tag = "2")]
    clock_ms: i64,
}

#[derive(Message)]
struct Game {
    #[prost(int32, tag = "1")]
    state: i32,
    #[prost(bool, tag = "2")]
    paused: bool,
    // GameFrame.debug is optional. Decode it as an empty message to discard
    // all actual statistics, network details and shard identifiers.
    #[prost(message, optional, tag = "5")]
    debug: Option<()>,
}

#[derive(Message)]
struct Vehicle {
    #[prost(message, optional, tag = "2")]
    state: Option<VehicleState>,
}

#[derive(Message)]
struct VehicleState {
    #[prost(message, optional, tag = "13")]
    travel: Option<Travel>,
}

#[derive(Message)]
struct Travel {
    #[prost(int32, tag = "1")]
    state: i32,
    #[prost(message, optional, tag = "4")]
    destination: Option<Place>,
}

#[derive(Message)]
struct Actor {
    #[prost(message, optional, tag = "2")]
    state: Option<ActorState>,
}

#[derive(Message)]
struct ActorState {
    #[prost(message, optional, tag = "6")]
    location: Option<Location>,
    #[prost(message, optional, tag = "7")]
    tracked: Option<Tracking>,
}

#[derive(Message)]
struct Location {
    #[prost(message, repeated, tag = "1")]
    hierarchy: Vec<Place>,
}

#[derive(Message)]
struct Tracking {
    #[prost(uint32, tag = "1")]
    revision: u32,
    #[prost(message, optional, tag = "2")]
    details: Option<Details>,
}

#[derive(Message)]
struct Details {
    #[prost(string, tag = "1")]
    id: String,
    #[prost(string, tag = "2")]
    title: String,
    #[prost(string, tag = "3")]
    giver: String,
    #[prost(message, optional, tag = "4")]
    objective: Option<Objective>,
    #[prost(uint32, tag = "5")]
    completed: u32,
    #[prost(uint32, tag = "6")]
    total: u32,
    #[prost(int64, optional, tag = "7")]
    ends_ms: Option<i64>,
}

#[derive(Message)]
struct Objective {
    #[prost(string, tag = "1")]
    text: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use bytes::{BufMut, BytesMut};
    use tokio::net::TcpListener;

    // Synthetic 5.0 protobuf, encoded separately from the projection. Includes
    // actor balance (12345) and handle, neither of which should reach the overlay.
    const FLIGHT: &[u8] = b"\x0a\x05\x08\x01\x10\xb8\x17\
        \x1a\x19\x12\x17\x6a\x15\x22\x13\x0a\x09Stanton2b\x12\x06Daymar\
        \x32\x6f\x12\x6d\x20\xb9\x60\x32\x2f\x0a\x12\x0a\x07Stanton\x12\x07Stanton\
        \x0a\x19\x0a\x0fStanton2_Orison\x12\x06Orison\
        \x3a\x27\x08\x04\x12\x23\x0a\x02ID\x12\x04Help\x1a\x06Rayari\
        \x22\x08\x0a\x06Rescue\x28\x02\x30\x05\x38\xea\x30\
        \x4a\x0eprivate handle\x4a\x02\x08\x03";

    fn on_foot(revision: u32) -> Packet {
        Packet {
            header: Some(Header {
                sequence: 2,
                clock_ms: 4250,
            }),
            actor: Some(Actor {
                state: Some(ActorState {
                    tracked: Some(Tracking {
                        revision,
                        details: None,
                    }),
                    location: None,
                }),
            }),
            game: Some(Game {
                state: IN_GAME,
                paused: false,
                debug: None,
            }),
            vehicle: None,
        }
    }

    #[test]
    fn validates_before_dialling() {
        for s in [
            "",
            " ",
            " x",
            "x ",
            "x\ny",
            "x\r",
            "é",
            "x\x7f",
            &"x".repeat(129),
        ] {
            assert!(!valid_passphrase(s));
        }
        assert!(valid_passphrase("a B~"));
        assert!(valid_passphrase(&"x".repeat(128)));
    }

    #[test]
    fn only_keeps_an_active_quantum_target() {
        let mut cache = ContractCache::default();
        for state in [0, 3, 4, 5, 2, 1, 23] {
            let mut packet = Packet::decode(FLIGHT).unwrap();
            let vehicle = packet.vehicle.as_mut().unwrap().state.as_mut().unwrap();
            vehicle.travel.as_mut().unwrap().state = state;
            let frame = cache.project(packet, 3000).unwrap();
            assert_eq!(frame.destination.is_some(), matches!(state, 0 | 3 | 4));
        }
    }

    #[test]
    fn keeps_only_details_for_the_current_revision() {
        let mut cache = ContractCache::default();
        let initial = cache
            .project(Packet::decode(FLIGHT).unwrap(), 3000)
            .unwrap();
        assert_eq!(
            serde_json::to_value(initial).unwrap(),
            serde_json::json!({
                "locations":[{"id":"Stanton","name":"Stanton"},{"id":"Stanton2_Orison","name":"Orison"}],
                "destination":{"id":"Stanton2b","name":"Daymar"},
                "contract":{"id":"ID","title":"Help","giver":"Rayari","objective":"Rescue",
                    "completed":2,"total":5,"remainingSeconds":4},
            })
        );
        let next = cache.project(on_foot(4), 4250).unwrap();
        assert_eq!(next.contract.unwrap().remaining_seconds, Some(2));
        assert!(next.destination.is_none());
        assert!(next.locations.is_empty());
        assert_eq!(
            cache
                .project(on_foot(4), 7000)
                .unwrap()
                .contract
                .unwrap()
                .remaining_seconds,
            Some(0)
        );
        assert!(cache.project(on_foot(5), 7001).unwrap().contract.is_none());
        assert!(cache.project(on_foot(4), 7002).unwrap().contract.is_none());
        let mut late = Packet::decode(FLIGHT).unwrap();
        late.actor
            .as_mut()
            .unwrap()
            .state
            .as_mut()
            .unwrap()
            .tracked
            .as_mut()
            .unwrap()
            .revision = 5;
        assert!(cache.project(late, 7003).unwrap().contract.is_some());
        assert!(cache.project(on_foot(0), 7004).unwrap().contract.is_none());
    }

    #[test]
    fn pause_hides_contract_data_and_session_changes_invalidate_it() {
        let mut cache = ContractCache::default();
        let mut paused = Packet::decode(FLIGHT).unwrap();
        paused.game.as_mut().unwrap().paused = true;
        assert!(cache.project(paused, 3000).is_none());
        assert!(cache.project(on_foot(4), 3100).unwrap().contract.is_some());
        for case in 0..4 {
            cache.project(Packet::decode(FLIGHT).unwrap(), 3000);
            let mut lost = on_foot(4);
            match case {
                0 => lost.actor = None,
                1 => lost.game = None,
                2 => lost.game.as_mut().unwrap().state = 2,
                _ => lost.actor.as_mut().unwrap().state.as_mut().unwrap().tracked = None,
            }
            let hidden = cache.project(lost, 3300);
            assert_eq!(hidden.is_none(), case != 3);
            assert!(cache.project(on_foot(4), 3400).unwrap().contract.is_none());
        }
    }

    // A real loopback HTTP/2 peer. No game installation, saved secret or
    // well-known port is involved. None leaves the stream open and silent.
    fn mock(
        packets: Vec<Vec<u8>>,
        status: Option<&'static str>,
    ) -> (Vec<Observation>, Result<(), StreamError>) {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(async {
                timeout(Duration::from_secs(5), async {
                    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
                    let endpoint =
                        Endpoint::from_shared(format!("http://{}", listener.local_addr().unwrap()))
                            .unwrap();
                    let server = tokio::spawn(async move {
                        let (socket, _) = listener.accept().await.unwrap();
                        let mut peer = h2::server::handshake(socket).await.unwrap();
                        let (req, mut respond) = peer.accept().await.unwrap().unwrap();
                        assert_eq!(req.method(), "POST");
                        assert_eq!(
                            req.uri().path(),
                            "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream"
                        );
                        assert_eq!(req.headers()["authorization"], "Bearer synthetic value");
                        let response = http::Response::builder()
                            .header("content-type", "application/grpc")
                            .body(())
                            .unwrap();
                        let mut tx = respond.send_response(response, false).unwrap();
                        for packet in packets {
                            let mut data = BytesMut::new();
                            data.put_u8(0);
                            data.put_u32(packet.len() as u32);
                            data.extend_from_slice(&packet);
                            tx.send_data(data.freeze(), false).unwrap();
                        }
                        if let Some(code) = status {
                            let mut headers = http::HeaderMap::new();
                            headers.insert("grpc-status", code.parse().unwrap());
                            tx.send_trailers(headers).unwrap();
                        }
                        // Drive HTTP/2 until the client disconnects.
                        assert!(!matches!(peer.accept().await, Some(Ok(_))));
                    });
                    let mut frames = vec![];
                    let result = match subscribe(endpoint, "synthetic value").await {
                        Ok(stream) => {
                            receive(stream, |f| frames.push(f), Duration::from_millis(300)).await
                        }
                        Err(error) => Err(error),
                    };
                    server.await.unwrap();
                    (frames, result)
                })
                .await
                .unwrap()
            })
    }

    #[test]
    fn grpc_skips_repeated_sequences_and_reports_clean_disconnect() {
        let frames = vec![FLIGHT.to_vec(), FLIGHT.to_vec(), on_foot(4).encode_to_vec()];
        let (seen, result) = mock(frames, Some("0"));
        assert_eq!(result, Ok(()));
        assert_eq!(seen.len(), 2);
        let Update::Playing(data) = &seen[1].update else {
            panic!("expected game data")
        };
        assert_eq!(data.contract.as_ref().unwrap().remaining_seconds, Some(2));
    }

    #[test]
    fn grpc_projects_debug_presence_without_statistics_and_clears_on_missing_game() {
        // Build field 5 independently from Game. An arbitrary shard identifier
        // and FPS value are private even when the game sends them to us.
        let mut flight = FLIGHT[..FLIGHT.len() - 4].to_vec();
        flight.extend_from_slice(b"\x4a\x10\x08\x03\x2a\x0c\x52\x05shard\x0d\x00\x00\x70\x42");
        let mut menu = on_foot(4);
        menu.game.as_mut().unwrap().paused = true;
        menu.game.as_mut().unwrap().debug = Some(());
        let mut idle = on_foot(4);
        idle.header.as_mut().unwrap().sequence = 3;
        let mut unknown = on_foot(4);
        unknown.header.as_mut().unwrap().sequence = 4;
        unknown.game = None;
        let (seen, result) = mock(
            vec![
                flight,
                menu.encode_to_vec(),
                idle.encode_to_vec(),
                unknown.encode_to_vec(),
            ],
            Some("0"),
        );
        assert_eq!(result, Ok(()));
        assert_eq!(
            seen.iter().map(|f| f.debug_info).collect::<Vec<_>>(),
            [Some(true), Some(true), Some(false), None]
        );
        assert!(matches!(seen[0].update, Update::Playing(_)));
        assert_eq!(seen[1].update, Update::Menu);
        assert_eq!(seen[3].update, Update::Standby);
        assert!(!format!("{seen:?}").contains("shard"));
    }

    #[test]
    fn menus_are_explicit_and_never_repeat_the_last_contract() {
        let mut cache = ContractCache::default();
        let initial = Packet::decode(FLIGHT).unwrap();
        assert!(matches!(cache.update(initial, 3000), Update::Playing(_)));
        let mut paused = on_foot(4);
        paused.game.as_mut().unwrap().paused = true;
        assert_eq!(cache.update(paused, 3001), Update::Menu);
        let Update::Playing(resumed) = cache.update(on_foot(4), 3002) else {
            panic!("expected automatic resumption")
        };
        assert_eq!(resumed.contract.unwrap().id, "ID");
        for (state, expected) in [
            (1, Update::Menu),
            (2, Update::Standby),
            (3, Update::Standby),
            (0, Update::Standby),
        ] {
            let mut lost = on_foot(4);
            lost.actor = None;
            lost.game.as_mut().unwrap().state = state;
            assert_eq!(cache.update(lost, 3300), expected);
        }
        let Update::Playing(fresh) = cache.update(on_foot(4), 3400) else {
            panic!("expected a new session")
        };
        assert!(fresh.contract.is_none());
    }

    #[test]
    fn grpc_rejects_malformed_frames_and_a_regenerated_passphrase() {
        let (seen, result) = mock(vec![vec![0xff]], Some("0"));
        assert!(seen.is_empty());
        assert_eq!(result, Err(StreamError::Unavailable));
        let (seen, result) = mock(vec![FLIGHT.to_vec()], Some("16"));
        assert_eq!(seen.len(), 1);
        assert_eq!(result, Err(StreamError::Unauthenticated));
    }

    #[test]
    fn grpc_times_out_on_a_frozen_stream() {
        let (seen, result) = mock(vec![FLIGHT.to_vec(), FLIGHT.to_vec()], None);
        assert_eq!(seen.len(), 1);
        assert_eq!(result, Err(StreamError::Unavailable));
    }
}
