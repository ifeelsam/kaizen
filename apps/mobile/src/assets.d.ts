// Metro turns an imported image into a number that <Image source> understands.
declare module '*.jpg' {
  const source: number;
  export default source;
}
declare module '*.webp' {
  const source: number;
  export default source;
}
