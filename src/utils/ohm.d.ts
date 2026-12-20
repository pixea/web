import "ohm-js";

// Ohm 17 exports this loader without a declaration.
declare module "ohm-js" {
  export function makeRecipe(recipe: unknown[]): Grammar;
}
