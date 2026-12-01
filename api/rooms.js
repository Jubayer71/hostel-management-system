const express = require('express');
const router = express.Router();

// MySQL connection
const db = require('../config/db');


// Add Room API

router.post('/add-room', (req, res) => {
  const { room_number } = req.body;

  // Check if room number is provided
  if (!room_number || !room_number.trim()) {
    return res.status(400).json({
      message: "Room number is required"
    });
  }

  const sql = "INSERT INTO rooms (room_number) VALUES (?)";

  db.query(sql, [room_number.trim()], (err, result) => {
    if (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          message: "Room already exists"
        });
      }

      return res.status(500).json({
        message: "Database error"
      });
    }

    res.status(201).json({
      message: "Room added successfully",
      roomId: result.insertId
    });
  });
});


// Student Seat Request API

router.post('/request-seat', (req, res) => {

  const { student_id } = req.body;

  if (!student_id) {
    return res.status(400).json({
      message: "Student ID is required"
    });
  }

  // Check whether student exists and already has a room
  const studentSql = `
    SELECT id, room_id
    FROM students
    WHERE id = ?
  `;

  db.query(studentSql, [student_id], (err, students) => {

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

    if (students[0].room_id !== null) {
      return res.status(400).json({
        message: "You already have an assigned room"
      });
    }

    // Check for an existing pending request
    const checkSql = `
      SELECT id
      FROM seat_requests
      WHERE student_id = ? AND status = 'Pending'
    `;

    db.query(checkSql, [student_id], (err, requests) => {

      if (err) {
        return res.status(500).json({
          message: "Database error"
        });
      }

      if (requests.length > 0) {
        return res.status(400).json({
          message: "You already have a pending seat request"
        });
      }

      // Insert new seat request
      const insertSql = `
        INSERT INTO seat_requests (student_id)
        VALUES (?)
      `;

      db.query(insertSql, [student_id], (err, result) => {

        if (err) {
          return res.status(500).json({
            message: "Could not submit seat request"
          });
        }

        res.status(201).json({
          message: "Seat request submitted successfully",
          requestId: result.insertId
        });

      });

    });

  });

});


// Get All Rooms API
router.get('/rooms', (req, res) => {
  const sql = `
    SELECT 
      r.id,
      r.room_number,
      r.capacity,
      COUNT(s.id) AS occupied,
      r.capacity - COUNT(s.id) AS available
    FROM rooms r
    LEFT JOIN students s ON r.id = s.room_id
    GROUP BY r.id, r.room_number, r.capacity
    ORDER BY r.room_number
  `;

  db.query(sql, (err, result) => {
    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    res.json(result);
  });
});


// Assign Student to Room API
router.put('/assign-room', (req, res) => {
  const { studentDbId, roomId } = req.body;

  // Check whether student exists
  db.query(
    "SELECT * FROM students WHERE id = ?",
    [studentDbId],
    (err, studentResult) => {
      if (err) return res.status(500).json({ message: "Database error" });

      if (studentResult.length === 0) {
        return res.status(404).json({ message: "Student not found" });
      }

      // Check whether room exists
      db.query(
        "SELECT * FROM rooms WHERE id = ?",
        [roomId],
        (err, roomResult) => {
          if (err) return res.status(500).json({ message: "Database error" });

          if (roomResult.length === 0) {
            return res.status(404).json({ message: "Room not found" });
          }

          // Check if student is already in this room
          if (studentResult[0].room_id == roomId) {
            return res.json({ message: "Student is already assigned to this room" });
          }

          // Count occupied beds
          db.query(
            "SELECT COUNT(*) AS occupied FROM students WHERE room_id = ?",
            [roomId],
            (err, countResult) => {
              if (err) return res.status(500).json({ message: "Database error" });

              const occupied = countResult[0].occupied;
              const capacity = roomResult[0].capacity;

              // Check room capacity
              if (occupied >= capacity) {
                return res.status(400).json({
                  message: "Room is full. Cannot assign more students."
                });
              }

              // Assign student to room
              db.query(
                "UPDATE students SET room_id = ?, room = ? WHERE id = ?",
                [roomId, roomResult[0].room_number, studentDbId],
                (err, updateResult) => {
                  if (err) {
                    return res.status(500).json({ message: "Database error" });
                  }

                  res.json({
                    message: "Student assigned to room successfully"
                  });
                }
              );
            }
          );
        }
      );
    }
  );
});


// Unassign Student from Room API
router.put('/unassign-room/:id', (req, res) => {
  const studentId = req.params.id;

  db.query(
    "SELECT * FROM students WHERE id = ?",
    [studentId],
    (err, result) => {
      if (err) {
        return res.status(500).json({ message: "Database error" });
      }

      if (result.length === 0) {
        return res.status(404).json({ message: "Student not found" });
      }

      if (result[0].room_id === null) {
        return res.status(400).json({
          message: "Student is not assigned to any room"
        });
      }

      db.query(
        "UPDATE students SET room_id = NULL, room = '' WHERE id = ?",
        [studentId],
        (err) => {
          if (err) {
            return res.status(500).json({
              message: "Database error"
            });
          }

          res.json({
            message: "Student unassigned successfully"
          });
        }
      );
    }
  );
});


//Admin Seat Management API

router.put('/seat-request/:id', (req, res) => {

  const requestId = req.params.id;
  const { status } = req.body;

  if (!['Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({
      message: "Invalid status"
    });
  }

  db.beginTransaction(err => {
    if (err) {
      return res.status(500).json({
        message: "Transaction error"
      });
    }

    // Find the pending request
    const requestSql = `
            SELECT student_id
            FROM seat_requests
            WHERE id = ? AND status = 'Pending'
            FOR UPDATE
        `;

    db.query(requestSql, [requestId], (err, requests) => {

      if (err || requests.length === 0) {
        return db.rollback(() => {
          res.status(err ? 500 : 404).json({
            message: err
              ? "Database error"
              : "Pending request not found"
          });
        });
      }

      const studentDbId = requests[0].student_id;

      // Rejection does not require room assignment
      if (status === 'Rejected') {
        return db.query(
          "UPDATE seat_requests SET status = 'Rejected' WHERE id = ?",
          [requestId],
          (err) => {
            if (err) {
              return db.rollback(() => {
                res.status(500).json({
                  message: "Could not reject request"
                });
              });
            }

            db.commit(err => {
              if (err) {
                return db.rollback(() => {
                  res.status(500).json({
                    message: "Transaction failed"
                  });
                });
              }

              res.json({
                message: "Seat request rejected"
              });
            });
          }
        );
      }

      // Check whether student already has a room
      db.query(
        "SELECT room_id FROM students WHERE id = ? FOR UPDATE",
        [studentDbId],
        (err, students) => {

          if (err || students.length === 0) {
            return db.rollback(() => {
              res.status(400).json({
                message: "Student not found"
              });
            });
          }

          if (students[0].room_id !== null) {
            return db.rollback(() => {
              res.status(400).json({
                message: "Student already has an assigned room"
              });
            });
          }

          // Find the first available room
          const roomSql = `
                        SELECT r.id, r.room_number
                        FROM rooms r
                        LEFT JOIN students s ON r.id = s.room_id
                        GROUP BY r.id, r.room_number, r.capacity
                        HAVING COUNT(s.id) < r.capacity
                        ORDER BY r.room_number
                        LIMIT 1
                        FOR UPDATE
                    `;

          db.query(roomSql, (err, rooms) => {

            if (err || rooms.length === 0) {
              return db.rollback(() => {
                res.status(400).json({
                  message: err
                    ? "Could not find available room"
                    : "No available rooms"
                });
              });
            }

            const room = rooms[0];

            // Assign student to room
            db.query(
              "UPDATE students SET room_id = ?, room = ? WHERE id = ?",
              [room.id, room.room_number, studentDbId],
              (err) => {

                if (err) {
                  return db.rollback(() => {
                    res.status(500).json({
                      message: "Room assignment failed"
                    });
                  });
                }

                // Approve request
                db.query(
                  "UPDATE seat_requests SET status = 'Approved' WHERE id = ?",
                  [requestId],
                  (err) => {

                    if (err) {
                      return db.rollback(() => {
                        res.status(500).json({
                          message: "Approval failed"
                        });
                      });
                    }

                    db.commit(err => {
                      if (err) {
                        return db.rollback(() => {
                          res.status(500).json({
                            message: "Transaction failed"
                          });
                        });
                      }

                      res.json({
                        message: "Seat approved and room assigned successfully",
                        room_number: room.room_number
                      });
                    });
                  }
                );
              }
            );
          });
        }
      );
    });
  });
});


// View Seat Request API

router.get('/seat-requests', (req, res) => {

  const sql = `
        SELECT
            sr.id AS request_id,
            sr.student_id,
            sr.status,
            sr.request_date,
            s.name,
            s.student_id AS university_id,
            s.phone,
            s.room
        FROM seat_requests sr
        JOIN students s ON sr.student_id = s.id
        ORDER BY sr.request_date DESC
    `;

  db.query(sql, (err, result) => {
    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    res.json(result);
  });
});


//Student seat status check API

router.get('/student-seat-status/:id', (req, res) => {

  const studentId = req.params.id;

  const sql = `
        SELECT
            s.id,
            s.name,
            s.room,
            s.room_id,
            sr.id AS request_id,
            sr.status,
            sr.request_date
        FROM students s
        LEFT JOIN seat_requests sr
            ON s.id = sr.student_id
        WHERE s.id = ?
        ORDER BY sr.request_date DESC
        LIMIT 1
    `;

  db.query(sql, [studentId], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    if (result.length === 0) {
      return res.status(404).json({
        message: "Student not found"
      });
    }

    res.json(result[0]);

  });

});


// Cancel Seat Request

router.delete('/cancel-seat-request/:id', (req, res) => {

  const requestId = req.params.id;
  const { student_id } = req.body;

  const sql = `
        DELETE FROM seat_requests
        WHERE id = ?
        AND student_id = ?
        AND status = 'Pending'
    `;

  db.query(sql, [requestId, student_id], (err, result) => {

    if (err) {
      return res.status(500).json({
        message: "Database error"
      });
    }

    if (result.affectedRows === 0) {
      return res.status(400).json({
        message: "Request not found or cannot be cancelled"
      });
    }

    res.json({
      message: "Seat request cancelled successfully"
    });

  });

});


module.exports = router;