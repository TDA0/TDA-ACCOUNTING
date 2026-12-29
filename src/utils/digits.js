/* The digits in what was typed or pasted; Arabic and Persian ones become Latin. */
export const digitsIn = (text) => text
  .replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660)
  .replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0)
  .replace(/\D/g, '');
