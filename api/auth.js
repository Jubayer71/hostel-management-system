const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');

// MySQL connection
const db = require('../config/db');


// Login API

router.post('/login', (req, res) => {

  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      message: "Username and password are required"
    });
  }

  const sql = `
    SELECT
      u.id,
      u.username,
      u.password,
      u.role,
      u.student_db_id,
      s.name AS student_name,
      s.student_id AS university_id,
      s.phone,
      s.room,
      s.room_id

    FROM users u

    LEFT JOIN students s
    ON u.student_db_id = s.id

    WHERE u.username = ?
  `;

  db.query(sql, [username], async (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    if (result.length === 0) {
      return res.status(401).json({
        message: "Invalid credentials"
      });
    }

    const user = result[0];

    try {

      let passwordMatch = false;

      // Check whether password is hashed
      if (user.password.startsWith('$2')) {

        passwordMatch = await bcrypt.compare(
          password,
          user.password
        );

      } else {

        // Temporary support for old plain-text passwords
        passwordMatch = password === user.password;

        // Automatically hash old password after successful login
        if (passwordMatch) {

          const hashedPassword = await bcrypt.hash(password, 10);

          db.query(
            'UPDATE users SET password = ? WHERE id = ?',
            [hashedPassword, user.id]
          );

        }

      }

      if (!passwordMatch) {
        return res.status(401).json({
          message: "Invalid credentials"
        });
      }

      // Remove password before sending user data
      delete user.password;

      res.json({
        message: "Login successful",
        user: user
      });

    } catch (error) {

      res.status(500).json({
        message: "Login error"
      });

    }

  });

});


// Change Student Password API

router.put('/change-password/:id', (req, res) => {

  const studentDbId = req.params.id;
  const { currentPassword, newPassword, confirmPassword } = req.body;

  // Validate fields
  if (!currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({
      message: "All password fields are required"
    });
  }

  // Check new password confirmation
  if (newPassword !== confirmPassword) {
    return res.status(400).json({
      message: "New passwords do not match"
    });
  }

  // Check minimum password length
  if (newPassword.length < 8) {
    return res.status(400).json({
      message: "Password must be at least 8 characters"
    });
  }

  // Find student login account
  const sql = `
    SELECT id, password
    FROM users
    WHERE student_db_id = ?
    AND role = 'student'
  `;

  db.query(sql, [studentDbId], async (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    if (result.length === 0) {
      return res.status(404).json({
        message: "Student account not found"
      });
    }

    const user = result[0];

    try {

      // Verify current password
      const passwordMatch = await bcrypt.compare(
        currentPassword,
        user.password
      );

      console.log("Password Debug:", {
        userId: user.id,
        hashLength: user.password.length,
        hashPrefix: user.password.substring(0, 7),
        inputType: typeof currentPassword,
        inputLength: currentPassword.length,
        passwordMatch: passwordMatch
      });

      if (!passwordMatch) {
        return res.status(401).json({
          message: "Current password is incorrect"
        });
      }

      // Hash new password
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      // Update password
      db.query(
        'UPDATE users SET password = ? WHERE id = ?',
        [hashedPassword, user.id],
        (err) => {

          if (err) {
            return res.status(500).json({
              message: "Could not update password"
            });
          }

          res.json({
            message: "Password changed successfully"
          });

        }
      );

    } catch (error) {

      res.status(500).json({
        message: "Password change failed"
      });

    }

  });

});


module.exports = router;