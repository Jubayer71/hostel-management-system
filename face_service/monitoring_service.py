import os
import cv2  # type: ignore[import-not-found]
import json
import time
import requests
import threading

from flask import Flask, Response, jsonify
from flask_cors import CORS


# ==========================================
# FLASK CONFIGURATION
# ==========================================

app = Flask(__name__)

CORS(app, origins=[
    "http://127.0.0.1:5500",
    "http://localhost:5500"
])


# ==========================================
# PATH CONFIGURATION
# ==========================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


# ==========================================
# FACE RECOGNITION MODEL
# ==========================================

recognizer = cv2.face.LBPHFaceRecognizer_create()

model_lock = threading.Lock()

MODEL_PATH = os.path.join(BASE_DIR, "face_model.yml")
LABEL_PATH = os.path.join(BASE_DIR, "labels.json")

recognizer.read(MODEL_PATH)

with open(LABEL_PATH, "r") as file:
    label_map = json.load(file)

face_detector = cv2.CascadeClassifier(
    cv2.data.haarcascades +
    "haarcascade_frontalface_default.xml"
)

ENTRY_THRESHOLD = 48
EXIT_THRESHOLD = 63


# ==========================================
# NODE.JS API CONFIGURATION
# ==========================================

API_URL = "http://localhost:3000"

last_sent = {}
COOLDOWN = 60

api_lock = threading.Lock()


# ==========================================
# CAMERA CONFIGURATION
# ==========================================

EXIT_CAMERA_URL = "http://10.195.50.8:4747/video"

entry_camera = None
exit_camera = None

monitoring = False
monitor_thread = None

stop_event = threading.Event()

entry_frame = None
exit_frame = None

entry_lock = threading.Lock()
exit_lock = threading.Lock()


# ==========================================
# API COMMUNICATION
# ==========================================

def send_entry_exit(student_id, event_type):

    key = (student_id, event_type)
    current_time = time.time()

    with api_lock:

        if current_time - last_sent.get(key, 0) < COOLDOWN:
            return

        try:

            response = requests.post(
                f"{API_URL}/face-entry-exit",
                json={
                    "student_id": str(student_id),
                    "event_type": event_type
                },
                timeout=2
            )

            print(
                "Entry/Exit API:",
                response.json(),
                flush=True
            )

            last_sent[key] = current_time

        except requests.RequestException as error:

            print(
                "Entry/Exit API error:",
                error,
                flush=True
            )


# ==========================================
# FACE RECOGNITION
# ==========================================

def recognize_faces(frame, camera_name, threshold):

    gray = cv2.cvtColor(
        frame,
        cv2.COLOR_BGR2GRAY
    )

    faces = face_detector.detectMultiScale(
        gray,
        scaleFactor=1.2,
        minNeighbors=5,
        minSize=(80, 80)
    )

    print(
        f"{camera_name}: Faces detected = {len(faces)}",
        flush=True
    )

    for (x, y, w, h) in faces:

        face = gray[y:y+h, x:x+w]

        face = cv2.resize(
            face,
            (200, 200)
        )

        with model_lock:
            label, confidence = recognizer.predict(face)

        print(
            f"{camera_name} | Label: {label} | "
            f"Confidence: {confidence:.2f}",
            flush=True
        )

        student_id = label_map.get(
            str(label),
            "Unknown"
        )

        if student_id != "Unknown" and confidence < threshold:

            color = (0, 255, 0)

            text = f"{student_id} ({confidence:.1f})"

            event_type = (
                "Entry"
                if camera_name == "Entry"
                else "Exit"
            )

            send_entry_exit(
                student_id,
                event_type
            )

        else:

            color = (0, 0, 255)

            text = "Unknown Person"

        cv2.rectangle(
            frame,
            (x, y),
            (x+w, y+h),
            color,
            2
        )

        cv2.putText(
            frame,
            text,
            (x, y-10),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            color,
            2
        )

    cv2.putText(
        frame,
        f"{camera_name} Camera",
        (20, 35),
        cv2.FONT_HERSHEY_SIMPLEX,
        1,
        (255, 255, 255),
        2
    )

    return frame


# ==========================================
# CAMERA MONITORING LOOP
# ==========================================

def camera_loop():
    print("CAMERA LOOP FUNCTION ENTERED!", flush=True)

    global entry_frame, exit_frame

    print("Camera monitoring started.", flush=True)

    while not stop_event.is_set():

        # ENTRY CAMERA

        if entry_camera is not None:

            success, frame = entry_camera.read()

            if success:

                # Mirror laptop webcam
                frame = cv2.flip(frame, 1)

                frame = recognize_faces(
                    frame,
                    "Entry",
                    ENTRY_THRESHOLD
                )

                success, buffer = cv2.imencode(
                    ".jpg",
                    frame
                )

                if success:

                    with entry_lock:
                        entry_frame = buffer.tobytes()

        # EXIT CAMERA

        if exit_camera is not None:

            success, frame = exit_camera.read()

            if success:

                frame = recognize_faces(
                    frame,
                    "Exit",
                    EXIT_THRESHOLD
                )

                success, buffer = cv2.imencode(
                    ".jpg",
                    frame
                )

                if success:

                    with exit_lock:
                        exit_frame = buffer.tobytes()

        time.sleep(0.01)

    print("Camera monitoring stopped.", flush=True)


# ==========================================
# START MONITORING
# ==========================================

def start_monitoring():

    global entry_camera
    global exit_camera
    global monitoring
    global monitor_thread
    global entry_frame
    global exit_frame

    if monitoring:
        return False, "Monitoring is already running."

    print("Opening cameras...", flush=True)

    # Open laptop webcam
    entry_camera = cv2.VideoCapture(0)

    # Open DroidCam
    exit_camera = cv2.VideoCapture(EXIT_CAMERA_URL)

    if not entry_camera.isOpened():

        entry_camera.release()
        exit_camera.release()

        entry_camera = None
        exit_camera = None

        return False, "Entry camera could not be opened."

    if not exit_camera.isOpened():

        entry_camera.release()
        exit_camera.release()

        entry_camera = None
        exit_camera = None

        return False, "Exit camera could not be opened."

    with entry_lock:
        entry_frame = None

    with exit_lock:
        exit_frame = None

    stop_event.clear()

    monitoring = True

    monitor_thread = threading.Thread(
        target=camera_loop,
        daemon=True
    )

    monitor_thread.start()

    print("Both cameras connected.", flush=True)

    return True, "Monitoring started successfully."


@app.route("/start-monitoring", methods=["POST"])
def start_monitoring_route():

    success, message = start_monitoring()

    status_code = 200 if success else 400

    return jsonify({
        "success": success,
        "message": message
    }), status_code


# ==========================================
# VIDEO STREAM GENERATOR
# ==========================================

def generate_frames(camera_type):

    while True:

        if camera_type == "entry":

            with entry_lock:
                frame = entry_frame

        else:

            with exit_lock:
                frame = exit_frame

        if frame is None:

            time.sleep(0.05)
            continue

        yield (
            b"--frame\r\n"
            b"Content-Type: image/jpeg\r\n\r\n"
            + frame +
            b"\r\n"
        )


# ==========================================
# ENTRY VIDEO ROUTE
# ==========================================

@app.route("/video/entry")
def entry_video():

    return Response(
        generate_frames("entry"),
        mimetype="multipart/x-mixed-replace; boundary=frame"
    )


# ==========================================
# EXIT VIDEO ROUTE
# ==========================================

@app.route("/video/exit")
def exit_video():

    return Response(
        generate_frames("exit"),
        mimetype="multipart/x-mixed-replace; boundary=frame"
    )


# ==========================================
# MONITORING STATUS
# ==========================================

@app.route("/monitoring-status", methods=["GET"])
def monitoring_status():

    return jsonify({
        "running": monitoring
    })


# ==========================================
# STOP MONITORING
# ==========================================

def stop_monitoring():

    global entry_camera
    global exit_camera
    global monitoring
    global entry_frame
    global exit_frame

    if not monitoring:
        return False, "Monitoring is already stopped."

    print("Stopping cameras...", flush=True)

    stop_event.set()

    if monitor_thread is not None:
        monitor_thread.join(timeout=5)

    if entry_camera is not None:

        entry_camera.release()
        entry_camera = None

    if exit_camera is not None:

        exit_camera.release()
        exit_camera = None

    with entry_lock:
        entry_frame = None

    with exit_lock:
        exit_frame = None

    monitoring = False

    print("Both cameras released.", flush=True)

    return True, "Monitoring stopped successfully."


@app.route("/stop-monitoring", methods=["POST"])
def stop_monitoring_route():

    success, message = stop_monitoring()

    status_code = 200 if success else 400

    return jsonify({
        "success": success,
        "message": message
    }), status_code


# ==========================================
# RELOAD FACE RECOGNITION MODEL
# ==========================================

@app.route("/reload-model", methods=["POST"])
def reload_model():

    global recognizer
    global label_map

    try:
        new_recognizer = cv2.face.LBPHFaceRecognizer_create()
        new_recognizer.read(MODEL_PATH)

        with open(LABEL_PATH, "r") as file:
            new_label_map = json.load(file)

        with model_lock:
            recognizer = new_recognizer
            label_map = new_label_map

        print("Face recognition model reloaded successfully!", flush=True)

        return jsonify({
            "success": True,
            "message": "Face recognition model reloaded successfully."
        })

    except Exception as error:

        print("Model reload error:", error, flush=True)

        return jsonify({
            "success": False,
            "message": str(error)
        }), 500


# ==========================================
# HOME ROUTE
# ==========================================

@app.route("/")
def home():

    return jsonify({
        "message": "Hostel Live Monitoring Service is running."
    })


# ==========================================
# RUN FLASK SERVICE
# ==========================================

if __name__ == "__main__":

    print("Hostel Live Monitoring Service", flush=True)
    print("Starting on port 5001...", flush=True)

    app.run(
        host="0.0.0.0",
        port=5001,
        debug=False,
        threaded=True
    )