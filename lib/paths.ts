export const resource = (path: string) => new URL("/" + path, location.origin).href;
