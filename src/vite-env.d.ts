/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module "tz-lookup" {
  export default function tzlookup(lat: number, lon: number): string;
}
