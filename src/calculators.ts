const units = {
  'Metres to kilometres': (value: number) => value / 1000,
  'Kilometres to metres': (value: number) => value * 1000,
  'Kilometres to miles': (value: number) => value / 1.609344,
  'Miles to kilometres': (value: number) => value * 1.609344,
  'Kilograms to pounds': (value: number) => value / 0.45359237,
  'Pounds to kilograms': (value: number) => value * 0.45359237,
  'Celsius to Fahrenheit': (value: number) => value * 9 / 5 + 32,
  'Fahrenheit to Celsius': (value: number) => (value - 32) * 5 / 9,
}

export const unitConversions = Object.keys(units)
const bases = { Binary: 2, Octal: 8, Decimal: 10, Hexadecimal: 16 } as const
export const numberBases = Object.keys(bases)

function decimalValue(raw: string, message: string): number {
  const value = Number(raw)
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()) || !Number.isFinite(value)) {
    throw new Error(message)
  }
  return value
}

export function convertUnit(raw: string, conversion: string): string {
  if (!Object.hasOwn(units, conversion)) throw new Error('Choose a unit conversion.')
  const value = decimalValue(raw, 'Enter a finite number to convert.')
  const result = units[conversion as keyof typeof units](value)
  if (!Number.isFinite(result)) throw new Error('The converted number is too large.')
  return `${Number(result.toPrecision(12))} ${conversion.split(' to ')[1].toLowerCase()}`
}

export function convertBase(raw: string, source: string, target: string): string {
  if (!Object.hasOwn(bases, source) || !Object.hasOwn(bases, target)) throw new Error('Choose the source and target bases.')
  const radix = bases[source as keyof typeof bases]
  const value = raw.trim()
  const negative = value.startsWith('-')
  const digits = value.replace(/^[+-]/, '').toLowerCase()
  if (!/^[0-9a-f]{1,256}$/.test(digits)) throw new Error('Enter an integer of up to 256 digits, without a base prefix.')
  let result = 0n
  for (const digit of digits) {
    const value = parseInt(digit, 16)
    if (value >= radix) throw new Error(`"${digit}" is not a valid ${source.toLowerCase()} digit.`)
    result = result * BigInt(radix) + BigInt(value)
  }
  return (negative ? -result : result).toString(bases[target as keyof typeof bases]).toUpperCase()
}

export function calculateCgpa(raw: string, scaleText: string): string {
  const scale = decimalValue(scaleText, 'Enter a positive maximum grade point.')
  if (scale <= 0) throw new Error('Enter a positive maximum grade point.')
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (!lines.length || lines.length > 500) throw new Error('Enter 1–500 rows, one credit and grade point pair per line.')
  let credits = 0
  let total = 0
  for (const [index, line] of lines.entries()) {
    const fields = line.split(',').map(field => field.trim())
    const message = `Row ${index + 1}: enter positive credits and a grade point between 0 and ${scale}, separated by a comma.`
    if (fields.length !== 2) throw new Error(message)
    const weight = decimalValue(fields[0], message)
    const grade = decimalValue(fields[1], message)
    if (weight <= 0 || grade < 0 || grade > scale) throw new Error(message)
    credits += weight
    total += weight * grade
  }
  if (!Number.isFinite(total) || !Number.isFinite(credits)) throw new Error('The totals are too large.')
  return `${(total / credits).toFixed(2)} / ${scale}`
}
