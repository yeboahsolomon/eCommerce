/**
 * Structured data for search engines, ready for a <script> tag. Sellers write
 * some of these texts: "<" must not be able to close the tag.
 */
export const jsonLd = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, '\\u003c') });
