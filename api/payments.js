const express = require('express');
const router = express.Router();
const MONTHLY_FEE = 3000;

// MySQL connection
const db = require('../config/db');


// Payment Part


// Generate Monthly Fees
router.post('/generate-monthly-fees', (req, res) => {

  const { month, year } = req.body;

  if (!month || month < 1 || month > 12 || !year) {
    return res.status(400).json({
      message: "Invalid month or year"
    });
  }

  const sql = `
        INSERT IGNORE INTO payments
        (student_id, amount, month, year, status)
        SELECT id, ?, ?, ?, 'Unpaid'
        FROM students
    `;

  db.query(sql, [MONTHLY_FEE, month, year], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Could not generate monthly fees",
        error: err.message
      });
    }

    res.json({
      message: "Monthly fees generated successfully",
      recordsCreated: result.affectedRows
    });

  });

});


// View Student Payment History
router.get('/student-payments/:id', (req, res) => {

  const studentId = req.params.id;

  const sql = `
        SELECT *
        FROM payments
        WHERE student_id = ?
        ORDER BY year DESC, month DESC
    `;

  db.query(sql, [studentId], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Could not fetch payment records",
        error: err.message
      });
    }

    res.json(result);

  });

});


//  Student Payment API
router.put('/pay-fee/:id', (req, res) => {

  const paymentId = req.params.id;

  const sql = `
        UPDATE payments
        SET status = 'Paid',
            payment_date = NOW()
        WHERE id = ?
        AND status = 'Unpaid'
    `;

  db.query(sql, [paymentId], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Payment failed",
        error: err.message
      });
    }

    if (result.affectedRows === 0) {
      return res.status(400).json({
        message: "Payment not found or already paid"
      });
    }

    res.json({
      message: "Payment successful"
    });

  });

});


// Admin View All Payments
router.get('/all-payments', (req, res) => {

  const sql = `
        SELECT
            p.id,
            s.name,
            s.student_id,
            p.amount,
            p.month,
            p.year,
            p.status,
            p.payment_date
        FROM payments p
        JOIN students s ON p.student_id = s.id
        ORDER BY p.year DESC, p.month DESC
    `;

  db.query(sql, (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Could not fetch payment records",
        error: err.message
      });
    }

    res.json(result);

  });

});


module.exports = router;