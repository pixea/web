/** The form and the server check contact details with the same patterns, so a
 *  mistake shows up next to the field and not after the order is sent. */
export const EMAIL = String.raw`(?!\.)(?!.*\.\.)[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+\-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}`;
/** 7 to 15 digits, written the way people do: 0900/123 456 or 0900.123.456. */
export const PHONE = String.raw`\+?(?:[ \(\)\-.\/]*[0-9]){7,15}[ \(\)\-.\/]*`;

export const POSTCODE = "[0-9]{3} ?[0-9]{2}";
export const whole = (pattern: string) => new RegExp(`^(?:${pattern})$`);
