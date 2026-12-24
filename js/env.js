/* Where the game is running, and what that place offers. The Node server and the
 * Android host answer this address themselves. On an ordinary web page, such as
 * GitHub Pages, online tables go over these public relays (see relay.js). */
window.LF_ENV = {
  apk: 'last-feather.apk',
  relay: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'],
};
