const files = import.meta.glob('../assets/places/*.svg', { eager: true, query: '?url', import: 'default' });

export const placeSymbol = (symbol) => files[`../assets/places/${symbol}.svg`];

// For elements of the class place-symbol
export const badgeVars = ({ color, glyph, symbol }) => ({
  '--color': color,
  '--glyph': glyph,
  '--symbol': `url("${placeSymbol(symbol)}")`,
});
