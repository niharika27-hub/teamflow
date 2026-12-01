import { body, param, query } from 'express-validator';

export const idParam = (name = 'id') => param(name).isMongoId().withMessage('Invalid id');

export const passwordRule = (field = 'password') =>
  body(field)
    .isString().withMessage('Password is required')
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters')
    .matches(/[a-z]/).withMessage('Password needs a lowercase letter')
    .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
    .matches(/\d/).withMessage('Password needs a number');

export const emailRule = (field = 'email') =>
  body(field).isString().trim().isEmail().withMessage('Valid email is required').isLength({ max: 254 }).normalizeEmail({ gmail_remove_dots: false });

export const pageQuery = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100'),
  query('order').optional({ values: 'falsy' }).isIn(['asc', 'desc']),
];
