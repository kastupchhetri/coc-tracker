// Loads the dataset for a Town Hall and reports changes, ignoring out-of-order responses.
// Views own one loader; call dispose() on unmount.

export function createDatasetLoader(repository, onUpdate) {
  let token = 0;
  const state = { th: null, dataset: null, source: null, error: null, loading: true };

  function apply(res) {
    Object.assign(state, { dataset: res.dataset, source: res.source, error: res.error ?? null, loading: false });
  }

  return {
    state,
    load(th) {
      state.th = th;
      const my = ++token;
      const cached = repository.peek(th);
      if (cached) { apply(cached); onUpdate(state); return; }

      Object.assign(state, { dataset: null, source: null, error: null, loading: true });
      onUpdate(state);
      repository.load(th).then((res) => {
        if (my !== token) return;
        apply(res);
        onUpdate(state);
      });
    },
    dispose() { token++; },
  };
}
