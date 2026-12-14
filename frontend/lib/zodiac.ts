export const zodiacSigns = [
  { id: 'aries', englishName: 'Aries', motif: 'मेंढा' },
  { id: 'taurus', englishName: 'Taurus', motif: 'वृषभ' },
  { id: 'gemini', englishName: 'Gemini', motif: 'मिथुन युगल' },
  { id: 'cancer', englishName: 'Cancer', motif: 'कर्क' },
  { id: 'leo', englishName: 'Leo', motif: 'सिंह' },
  { id: 'virgo', englishName: 'Virgo', motif: 'कन्या' },
  { id: 'libra', englishName: 'Libra', motif: 'तुला' },
  { id: 'scorpio', englishName: 'Scorpio', motif: 'वृश्चिक' },
  { id: 'sagittarius', englishName: 'Sagittarius', motif: 'धनुर्धर' },
  { id: 'capricorn', englishName: 'Capricorn', motif: 'मकर' },
  { id: 'aquarius', englishName: 'Aquarius', motif: 'जल कलश' },
  { id: 'pisces', englishName: 'Pisces', motif: 'मीन युगल' },
] as const;

export function zodiacFor(id: string) {
  const index = zodiacSigns.findIndex((sign) => sign.id === id);
  return index < 0 ? undefined : { ...zodiacSigns[index], tile: index };
}

const dailyColours = [
  { hi: 'नीला', en: 'Blue', swatch: '#355f98' },
  { hi: 'हरा', en: 'Green', swatch: '#4f7658' },
  { hi: 'पीला', en: 'Yellow', swatch: '#e1b631' },
  { hi: 'लाल', en: 'Red', swatch: '#b64c43' },
  { hi: 'सफेद', en: 'White', swatch: '#ffffff' },
  { hi: 'गुलाबी', en: 'Pink', swatch: '#cd8ba0' },
  { hi: 'नारंगी', en: 'Orange', swatch: '#d68444' },
  { hi: 'बैंगनी', en: 'Purple', swatch: '#826394' },
  { hi: 'सुनहरा', en: 'Gold', swatch: '#c79b38' },
  { hi: 'आसमानी', en: 'Sky blue', swatch: '#84b9ce' },
] as const;

// The server supplies the Indian edition date. Use it as a calendar day for every reader.
export function dailyLuckyDetails(editionDate: string, signIndex: number) {
  const day = Date.parse(`${editionDate}T00:00:00Z`) / 86_400_000;
  if (!Number.isInteger(day)) return undefined;

  const rotation = day + signIndex;
  const colour = dailyColours[((rotation % dailyColours.length) + dailyColours.length) % dailyColours.length];
  return { colour, number: ((rotation % 9) + 9) % 9 + 1 };
}
