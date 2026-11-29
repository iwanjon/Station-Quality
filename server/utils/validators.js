// utils/validators.js

export const isValidEmail = (email) => {
    // A standard Regex pattern that ensures the email has a name, an '@', a domain, and a '.'
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
};

/** A single text or number. Arrays and objects would change the meaning of a database condition. */
export const isScalar = (value) => ['string', 'number'].includes(typeof value);

export const isValidPassword = (password) => {
    // Checks if it exists, is a string, and is at least 4 characters long
    return typeof password === 'string' && password.length >= 4;
};