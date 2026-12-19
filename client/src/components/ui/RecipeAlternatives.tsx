import { useI18n, loc } from '../../i18n/I18nContext';
import type { MaterialSlot } from '../../types';
import { Typography } from '../../ui/system';
import { formatSlotQuantity, getSlotRequirementName } from '../../utils/crafting';

function ingredient(slot: MaterialSlot) {
  return `${getSlotRequirementName(slot)} (${formatSlotQuantity(slot)}${slot.minQuality ? `, Q${slot.minQuality}+` : ''})`;
}

/** Keep interchangeable inputs out of the list of mandatory ingredients. */
export function RecipeAlternatives({ slots }: { slots: MaterialSlot[] }) {
  const { t, lang } = useI18n();
  return slots.map(slot => {
    if (!slot.alternatives?.length) return null;
    const options = slot.alternatives.map(ingredient).join(t(' or ', ' ou ', ' oder '));
    const selected = ingredient(slot);
    return (
      <Typography key={slot.id} component="p" variant="body2" sx={{ px: 1.5, py: 1, color: 'text.secondary' }}>
        <strong>{loc(slot.label, lang)}</strong>{' · '}
        {t(
          `The planner uses ${selected}. You can substitute ${options} in game.`,
          `Le planificateur utilise ${selected}. En jeu, vous pouvez aussi utiliser ${options}.`,
          `Der Planer rechnet mit ${selected}. Im Spiel kannst du stattdessen ${options} verwenden.`,
        )}
      </Typography>
    );
  });
}
