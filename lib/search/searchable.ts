/** Punctuation alone ("& %") reaches the server as wildcards and returns noise. */
export const isSearchableTerm = (term: string): boolean => /[\p{L}\p{N}]/u.test(term)
