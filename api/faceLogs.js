const express = require('express');
const router = express.Router();

// MySQL connection
const db = require('../config/db');


// ==========================================
// FACE RECOGNITION - ENTRY / EXIT LOGGING
// ==========================================

router.post('/face-entry-exit', (req, res) => {

  const { student_id, event_type } = req.body;

  // Validate input
  if (!student_id || !['Entry', 'Exit'].includes(event_type)) {
    return res.status(400).json({
      message: "Invalid student ID or event type"
    });
  }

  // Find internal database ID using university student ID
  const findStudentSQL = `
        SELECT id
        FROM students
        WHERE student_id = ?
        LIMIT 1
    `;

  db.query(findStudentSQL, [student_id], (err, students) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    if (students.length === 0) {
      return res.status(404).json({
        message: "Student not found"
      });
    }

    const internalID = students[0].id;

    // Prevent duplicate logs within 60 seconds
    const checkSQL = `
            SELECT id
            FROM entry_exit_logs
            WHERE student_id = ?
            AND event_type = ?
            AND event_time >= NOW() - INTERVAL 60 SECOND
            LIMIT 1
        `;

    db.query(checkSQL, [internalID, event_type], (err, existing) => {

      if (err) {
        return res.status(500).json({
          message: "Database error"
        });
      }

      if (existing.length > 0) {
        return res.json({
          message: "Duplicate event ignored"
        });
      }

      // Insert new entry/exit log
      const insertSQL = `
                INSERT INTO entry_exit_logs
                (student_id, event_type)
                VALUES (?, ?)
            `;

      db.query(insertSQL, [internalID, event_type], (err) => {

        if (err) {
          return res.status(500).json({
            message: "Could not save entry/exit log"
          });
        }

        res.json({
          message: "Entry/Exit logged successfully",
          student_id: student_id,
          event_type: event_type
        });

      });

    });

  });

});


// Get all student entry/exit logs

router.get('/entry-exit-logs', (req, res) => {

  const sql = `
        SELECT
            logs.id,
            students.name,
            students.student_id,
            logs.event_type,
            logs.event_time
        FROM entry_exit_logs AS logs
        LEFT JOIN students
        ON logs.student_id = students.id
        ORDER BY logs.event_time DESC
    `;

  db.query(sql, (err, results) => {

    if (err) {
      console.log(err);
      return res.status(500).json({
        message: "Failed to retrieve entry/exit logs"
      });
    }

    res.json(results);
  });

});


module.exports = router;