/** Component stylesheet declarations used by the browser compiler. */
declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}
