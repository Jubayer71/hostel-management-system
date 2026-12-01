const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// Mount feature routes
app.use('/', require('./api/auth'));
app.use('/', require('./api/students'));
app.use('/', require('./api/rooms'));
app.use('/', require('./api/payments'));
app.use('/', require('./api/noticesComplaints'));
app.use('/', require('./api/faceLogs'));

app.listen(3000, () => {
  console.log("Server running on port 3000");
});