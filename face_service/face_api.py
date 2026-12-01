import subprocess
import sys
from flask import Flask, request, jsonify
from flask_cors import CORS

import base64
import numpy as np
import cv2  # pyright: ignore[reportMissingImports]
import os

app = Flask(__name__)

# Enable CORS for Live Server
CORS(app, resources={
    r"/*": {
        "origins": [
            "http://127.0.0.1:5500",
            "http://localhost:5500"
        ]
    }
})

# Project directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Dataset directory
DATASET_DIR = os.path.join(BASE_DIR, "dataset")

os.makedirs(DATASET_DIR, exist_ok=True)


# Test API
@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "Hostel Face Registration API is running!"
    })


# Capture and save face
@app.route("/capture-face", methods=["POST"])
def capture_face():

    data = request.get_json()

    if not data:
        return jsonify({"error": "Invalid request"}), 400

    student_id = data.get("student_id")
    image_data = data.get("image")

    if not student_id or not image_data:
        return jsonify({
            "error": "Student ID and image are required"
        }), 400

    try:
        # Remove Base64 prefix
        image_data = image_data.split(",")[1]

        # Decode image
        image_bytes = base64.b64decode(image_data)
        image_array = np.frombuffer(image_bytes, np.uint8)

        frame = cv2.imdecode(
            image_array,
            cv2.IMREAD_COLOR
        )

        if frame is None:
            return jsonify({"error": "Invalid image"}), 400

        # Detect face
        gray = cv2.cvtColor(
            frame,
            cv2.COLOR_BGR2GRAY
        )

        face_detector = cv2.CascadeClassifier(
            cv2.data.haarcascades +
            "haarcascade_frontalface_default.xml"
        )

        faces = face_detector.detectMultiScale(
            gray,
            scaleFactor=1.3,
            minNeighbors=5
        )

        if len(faces) == 0:
            return jsonify({
                "error": "No face detected. Try again."
            }), 400

        # Select largest face
        x, y, w, h = max(
            faces,
            key=lambda face: face[2] * face[3]
        )

        face = gray[y:y+h, x:x+w]

        # Create student folder
        student_folder = os.path.join(
            DATASET_DIR,
            student_id
        )

        os.makedirs(student_folder, exist_ok=True)

        # Find next image number
        existing = [
            f for f in os.listdir(student_folder)
            if f.startswith("face_") and f.endswith(".jpg")
        ]

        image_number = len(existing) + 1

        image_path = os.path.join(
            student_folder,
            f"face_{image_number}.jpg"
        )

        # Save image
        saved = cv2.imwrite(image_path, face)

        if not saved:
            return jsonify({
                "error": "Could not save face image"
            }), 500

        return jsonify({
            "message": "Face image saved successfully",
            "student_id": student_id,
            "total_images": image_number
        })

    except Exception as error:

        print("Face capture error:", error)

        return jsonify({
            "error": "Face capture failed"
        }), 500


@app.route("/train-model", methods=["POST"])
def train_model():

    TRAIN_SCRIPT = os.path.join(BASE_DIR, "train_model.py")

    try:
        result = subprocess.run(
            [sys.executable, TRAIN_SCRIPT],
            capture_output=True,
            text=True,
            timeout=120
        )

        if result.returncode != 0:
            print("Training error:", result.stderr, flush=True)

            return jsonify({
                "success": False,
                "message": "Model training failed.",
                "error": result.stderr
            }), 500

        print(result.stdout, flush=True)

        return jsonify({
            "success": True,
            "message": "Face recognition model trained successfully."
        })

    except Exception as error:

        return jsonify({
            "success": False,
            "message": str(error)
        }), 500    


if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=False
    )
