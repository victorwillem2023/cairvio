/** How something they liked on a card is kept: the place of the question, of the option in it, and of the words. */
export const likeAt = (block: number, option: number, like: number) => `${block}.${option}.${like}`;
