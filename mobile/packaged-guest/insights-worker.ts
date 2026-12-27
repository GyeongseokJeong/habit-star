import { links, type Series } from "../../lib/insights/engine";
self.onmessage = (event: MessageEvent<Series[]>) =>
  self.postMessage(links(event.data));
