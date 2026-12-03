// A refusal with a message written for the person (shown as is). A leaf module, so client code (the 2.3 forms, the photo
// shrinker) and the pure rules in src/lib can throw and recognise it without importing a server module.

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
