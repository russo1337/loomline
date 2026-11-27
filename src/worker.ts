import { schedule } from "./schedule";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, result: schedule(data.project) });
  } catch (e) {
    self.postMessage({ id: data.id, error: String((e as Error).message) });
  }
};
