/* ---------------------------------------------------------------------------
   Field checks for the public enquiry forms. They only catch an obvious slip
   before a round trip; the server validates every submission again.
   --------------------------------------------------------------------------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[6-9]\d{9}$/;

export const check = {
  required: (label) => (v) => (String(v || '').trim() ? '' : `${label} is required`),
  email: (v) => (!v ? 'Email is required' : EMAIL.test(v.trim()) ? '' : 'Enter a valid email address'),
  /** A mobile number is optional, but when one is given it has to be a real one. */
  optionalPhone: (v) => {
    const digits = String(v || '').replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
    return !digits || PHONE.test(digits) ? '' : 'Enter a valid 10-digit Indian mobile number';
  },
};
