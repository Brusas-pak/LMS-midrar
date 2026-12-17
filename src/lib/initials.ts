/** Two-letter initials from a name ("Muhammad Ali" → "MA"). Plain function: safe on the server and in the browser. */
export const initialsOf = (name: string) =>
  name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(-2).map((w) => w[0]!.toUpperCase()).join('');
