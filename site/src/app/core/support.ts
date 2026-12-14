// "Support Art Doomscroll": the donation jar on monobank (cards, Apple Pay, Google Pay). Opens in a new tab; nothing
// about the donor passes through the site. The extension's popup links to the same jar (extension/utils/site.ts).
// Links to it send no Referer (rel="noreferrer", referrerpolicy="no-referrer"): the jar's page passes
// document.referrer to monobank's API, which fails on some (a localhost one gave "Connection error (200)").
export const SUPPORT_URL = 'https://send.monobank.ua/jar/2KfzjqsFmM';
