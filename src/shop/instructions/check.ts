export const requestLimit = 2000;

/** Contact details have no place in a print request. */
export const isPrivate = (text: string) =>
  /[^\s@]+@[^\s@]+\.[^\s@]+|(?:\+?\d[ -]?){9,}/.test(text);
