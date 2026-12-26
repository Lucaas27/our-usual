// Goes in front of all the app's code, because React looks for this once, as it loads. entry.js reads
// from it what is on the screen and when that last changed.
globalThis.drawing = { root: undefined, commits: 0, onDraw: () => undefined };
// oxlint-disable-next-line no-underscore-dangle -- React's own name for it.
globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true,
  renderers: new Map(),
  inject: () => 1,
  onCommitFiberRoot: (_, root) => {
    globalThis.drawing.root = root;
    globalThis.drawing.commits += 1;
    globalThis.drawing.onDraw();
  },
  onCommitFiberUnmount: () => undefined,
  onPostCommitFiberRoot: () => undefined,
  onScheduleFiberRoot: () => undefined,
  checkDCE: () => undefined,
};
