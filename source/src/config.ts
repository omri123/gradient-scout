/** Settings of the public site. An empty value switches the feature off. */

/** GoatCounter account name: the first part of <name>.goatcounter.com. */
export const COUNTER_ACCOUNT: string = 'gradient-scout';
/** Visits are counted only here, not in local copies or tests. */
export const PUBLIC_HOST = 'omri123.github.io';
/** Public link of the feedback form for people without a GitHub account. */
export const FEEDBACK_FORM: string = 'https://tally.so/r/DqeeZZ';

/** The only outside address the page may contact, or '' when visits are not counted. */
export const counterEndpoint = (account: string) =>
  account ? `https://${account}.goatcounter.com/count` : '';
