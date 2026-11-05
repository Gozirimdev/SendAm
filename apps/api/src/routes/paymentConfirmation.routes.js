const express = require('express');
const router = express.Router();
const controller = require('../controllers/paymentConfirmation.controller');

router.post('/', controller.postPaymentConfirmation);

module.exports = router;
