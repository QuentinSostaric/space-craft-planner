const NNBSP = ' ';
const NBSP = ' ';

/**
 * French typography for interface text: a narrow no-break space before ; : ! ? and %,
 * and a no-break space inside « », so punctuation never starts a line.
 */
export function frenchTypography(value: string): string {
  if (!value) return value;
  return value
    .replace(/(\S)[  ]([;:!?])/g, `$1${NNBSP}$2`)
    .replace(/(\d)[  ]%/g, `$1${NNBSP}%`)
    .replace(/«[  ]?/g, `«${NBSP}`)
    .replace(/[  ]?»/g, `${NBSP}»`);
}
