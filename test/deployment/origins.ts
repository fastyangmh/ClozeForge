export const staticPort = 4185;
export const composePort = 4186;
export const staticOrigin = "http://127.0.0.1:" + staticPort;

export type Origins = {
  preview: string;
  staticOrigin: string;
  container: string;
};
