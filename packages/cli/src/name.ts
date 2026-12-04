// The Hub's own rule, so a name it would refuse is refused before any upload.
const rule = /^(?=.{3,30}$)[a-z](?:-?[a-z0-9])+$/;

export function checkName(name: string): void {
  if (!rule.test(name)) {
    throw new Error(
      `${name} is not a motty name. A motty name is 3 to 30 lowercase letters, digits and single hyphens, starting with a letter.`,
    );
  }
}
