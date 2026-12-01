const express = require('express');
const router = express.Router();

// MySQL connection
const db = require('../config/db');


//Add Notice API

router.post('/add-notice', (req, res) => {
  const { title, description } = req.body;

  db.query(
    "INSERT INTO notices (title, description) VALUES (?, ?)",
    [title, description],
    (err, result) => {
      if (err) return res.send(err);
      res.send({ message: "Notice added" });
    }
  );
});

//Get Notice API

router.get('/notices', (req, res) => {
  db.query("SELECT * FROM notices", (err, result) => {
    if (err) return res.send(err);
    res.json(result);
  });
});

//Submit Complaint API

router.post('/add-complaint', (req, res) => {
  const { student_username, message } = req.body;

  db.query(
    "INSERT INTO complaints (student_username, message, status) VALUES (?, ?, 'pending')",
    [student_username, message],
    (err, result) => {
      if (err) return res.send(err);
      res.send({ message: "Complaint submitted" });
    }
  );
});

//View Complaints API

router.get('/complaints', (req, res) => {
  db.query("SELECT * FROM complaints", (err, result) => {
    if (err) return res.send(err);
    res.json(result);
  });
});


//Resolved complaint status API

router.put('/resolve-complaint/:id', (req, res) => {
  const id = req.params.id;

  db.query(
    "UPDATE complaints SET status='resolved' WHERE id=?",
    [id],
    (err, result) => {
      if (err) return res.send(err);

      res.send({ message: "Complaint resolved" });
    }
  );
});


// Get complaints submitted by a specific student

router.get('/student-complaints/:username', (req, res) => {

  const username = req.params.username;

  const sql = `
        SELECT id, student_username, message, status
        FROM complaints
        WHERE student_username = ?
        ORDER BY id DESC
    `;

  db.query(sql, [username], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    res.json(result);

  });

});


module.exports = router;