import { findCard, refineCard, measure } from "./core.js";
let photo;
onmessage = ({ data }) => {
  if (data.rgba) photo = data;
  const { rgba, w, h } = photo, card = data.quad ? { quad: data.snap ? refineCard(rgba, w, h, data.quad) : data.quad } : findCard(rgba, w, h);
  postMessage({ id: data.id, card, found: !!card, ...(card ? measure(rgba, w, h, card.quad) : { lines: [] }) });
};
