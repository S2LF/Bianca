const files = import.meta.glob<string>('./piano/*.ogg', { eager: true, query: '?url', import: 'default' })
export const sampleUrl = (n: number): string | undefined => files[`./piano/${n}.ogg`]

/** Notes échantillonnées : une toutes les 3 notes. */
export const FIRST = 30
export const LAST = 99
/**
 * Écart mesuré de chaque échantillon avec l'accordage égal, en centièmes de demi-ton.
 * Un vrai piano est accordé un peu plus large ; on le corrige pour jouer juste avec FL Studio.
 */
export const OFF_TUNE: Record<number, number> = { 30: -10.0, 33: -7.9, 36: -11.3, 39: -11.4, 42: -5.3, 45: -6.5, 48: -2.8, 51: -1.7, 54: -5.5, 57: 0.9, 60: 0.5, 63: 1.1, 66: -3.5, 69: 0.5, 72: 4.1, 75: 2.3, 78: 1.8, 81: 7.8, 84: 6.2, 87: 9.8, 90: 13.8, 93: 15.7, 96: 23.7, 99: 18.6 }
