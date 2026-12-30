/** AOP targets, the AOP file and month close need database change 028. They stay out of sight
 *  until it is live; then this file and its uses go. A local build can switch them on. */
export const SETUP_028 = process.env.NEXT_PUBLIC_SETUP_028 === "on";
