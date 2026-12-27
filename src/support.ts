/**
 * Where support goes. The only place with the addresses: text, link and QR code all come from here.
 * A mistake sends money to nobody, so the tests check the addresses and read the codes.
 */
export const ADDRESSES = {
  lightning: at('lightning', 'milan@cake.cash'),
  monero: at('monero', '89vCdbQrGrWiHZ3W3YLQaF98eSZgMoZNjEYGzR6wgY5X1LLQ9jWAtbWdCB2GxWcidiUAqn4hotdmARsUakwB7rFrD5Ydmfz'),
  zcash: at('zcash', 'u1qcvuetpcxykrc0gk33el9ezwlqjth0k4s4e5v29gsrn5wm9xc7um9fs9catpx6rnczrsefnc4skz6dypvw8l583t8kjpy7pjdvvve2rt'),
};
export type Coin = keyof typeof ADDRESSES;

function at(scheme: string, address: string) {
  return { address, link: `${scheme}:${address}` };
}
