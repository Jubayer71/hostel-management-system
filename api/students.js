const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const MONTHLY_FEE = 3000;

// MySQL connection
const db = require('../config/db');


// Add Student API + Automatically Create Login + Payment Record

router.post('/add-student', async (req, res) => {

  const { name, student_id, phone } = req.body;

  // Validate required fields
  if (!name || !student_id) {
    return res.status(400).json({
      message: "Name and Student ID are required"
    });
  }

  // Default password for every new student
  const password = "Student@123";

  try {

    // Hash the default password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Start database transaction
    db.beginTransaction((err) => {

      if (err) {
        return res.status(500).json({
          message: "Transaction error"
        });
      }

      // Insert student information
      const studentSql = `
        INSERT INTO students (name, student_id, phone)
        VALUES (?, ?, ?)
      `;

      db.query(
        studentSql,
        [name, student_id, phone || ''],
        (err, result) => {

          if (err) {
            return db.rollback(() => {
              res.status(500).json({
                message: "Could not add student. Student ID may already exist."
              });
            });
          }

          // Get newly created student database ID
          const studentDbId = result.insertId;

          // Automatically create student login account
          const userSql = `
            INSERT INTO users (username, password, role, student_db_id)
            VALUES (?, ?, 'student', ?)
          `;

          db.query(
            userSql,
            [student_id, hashedPassword, studentDbId],
            (err) => {

              if (err) {
                return db.rollback(() => {
                  res.status(500).json({
                    message: "Student login account could not be created"
                  });
                });
              }

              // Get current month and year
              const now = new Date();
              const currentMonth = now.getMonth() + 1;
              const currentYear = now.getFullYear();

              // Automatically create monthly payment record
              const paymentSql = `
                INSERT INTO payments
                (student_id, amount, month, year, status)
                VALUES (?, ?, ?, ?, 'Unpaid')
              `;

              db.query(
                paymentSql,
                [studentDbId, MONTHLY_FEE, currentMonth, currentYear],
                (err) => {

                  if (err) {
                    return db.rollback(() => {
                      res.status(500).json({
                        message: "Payment record could not be created"
                      });
                    });
                  }

                  // Commit all three database operations
                  db.commit((err) => {

                    if (err) {
                      return db.rollback(() => {
                        res.status(500).json({
                          message: "Could not save student information"
                        });
                      });
                    }

                    res.status(201).json({
                      message: "Student, login account and payment record created successfully",
                      username: student_id,
                      default_password: password,
                      student_db_id: studentDbId
                    });

                  });

                }
              );

            }
          );

        }
      );

    });

  } catch (error) {

    res.status(500).json({
      message: "Password hashing failed"
    });

  }

});


// Update Student API

router.put('/update-student/:id', (req, res) => {

  const id = req.params.id;
  const { name, student_id, phone } = req.body;

  if (!name || !student_id) {
    return res.status(400).json({
      message: "Name and Student ID are required"
    });
  }

  const sql = `
    UPDATE students
    SET name = ?, student_id = ?, phone = ?
    WHERE id = ?
  `;

  db.query(
    sql,
    [name.trim(), student_id.trim(), phone || '', id],
    (err, result) => {

      if (err) {

        if (err.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            message: "This Student ID already exists"
          });
        }

        return res.status(500).json({
          message: "Could not update student",
          error: err.message
        });
      }

      if (result.affectedRows === 0) {
        return res.status(404).json({
          message: "Student not found"
        });
      }

      res.json({
        message: "Student updated successfully"
      });

    }
  );

});


// Delete Student API

router.delete('/delete-student/:id', (req, res) => {

  const id = req.params.id;

  const sql = "DELETE FROM students WHERE id = ?";

  db.query(sql, [id], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Could not delete student",
        error: err.message
      });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({
        message: "Student not found"
      });
    }

    res.json({
      message: "Student deleted successfully"
    });

  });

});


// Update Student Profile API

router.put('/student-profile/:id', (req, res) => {

  const studentDbId = req.params.id;
  const { name, phone } = req.body;

  // Validate name
  if (!name || !name.trim()) {
    return res.status(400).json({
      message: "Name is required"
    });
  }

  const sql = `
    UPDATE students
    SET name = ?, phone = ?
    WHERE id = ?
  `;

  db.query(
    sql,
    [name.trim(), phone || '', studentDbId],
    (err, result) => {

      if (err) {
        return res.status(500).json({
          message: "Could not update student profile"
        });
      }

      if (result.affectedRows === 0) {
        return res.status(404).json({
          message: "Student not found"
        });
      }

      res.json({
        message: "Profile updated successfully"
      });

    }
  );

});


// Get all students
router.get('/students', (req, res) => {

  const sql = `
        SELECT
            id,
            name,
            student_id,
            room,
            phone
        FROM students
        ORDER BY id DESC
    `;

  db.query(sql, (err, results) => {

    if (err) {
      console.log(err);

      return res.status(500).json({
        message: "Failed to retrieve students"
      });
    }

    res.json(results);

  });

});


module.exports = router;