// Shared logical view size. h is fixed at 540 game px; w grows on wide screens (up to 21:9) so the stage can fill the whole display.
// s is the render scale (canvas backing pixels per game px), up to 2, so the picture stays sharp on HiDPI and large screens.
export const view = { w: 960, h: 540, s: 1 };
// q: image smoothing quality for the whole canvas ('high' on desktop, 'medium' on phones: much cheaper for big painted layers).
view.q = 'high';
