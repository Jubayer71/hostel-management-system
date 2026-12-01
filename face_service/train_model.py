import cv2  # pyright: ignore[reportMissingImports]
import os
import json
import numpy as np

# Get the current script directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Dataset folder
DATASET_DIR = os.path.join(BASE_DIR, "dataset")

# Face recognizer
recognizer = cv2.face.LBPHFaceRecognizer_create()

faces = []
labels = []

label_map = {}
current_label = 0

# Read each student's folder
for student_id in os.listdir(DATASET_DIR):

    student_folder = os.path.join(DATASET_DIR, student_id)

    # Skip files and read only folders
    if not os.path.isdir(student_folder):
        continue

    print("Loading faces for:", student_id)

    # Assign a numeric label to this student
    label_map[current_label] = student_id

    # Read all images inside the student's folder
    for image_name in os.listdir(student_folder):

        image_path = os.path.join(student_folder, image_name)

        # Load image in grayscale
        image = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)

        if image is None:
            print("Could not read:", image_path)
            continue

        # Resize all images to the same dimensions
        image = cv2.resize(image, (200, 200))

        faces.append(image)
        labels.append(current_label)

    current_label += 1


    # Check whether training images were found
if len(faces) == 0:
    print("No face images found! Please check the dataset folder.")

else:
    # Convert labels into NumPy array
    labels = np.array(labels)

    print("\nTraining face recognition model...")

    # Train the LBPH model
    recognizer.train(faces, labels)

    # Save trained model
    model_path = os.path.join(BASE_DIR, "face_model.yml")
    recognizer.save(model_path)

    # Save student ID mapping
    label_path = os.path.join(BASE_DIR, "labels.json")

    with open(label_path, "w") as file:
        json.dump(label_map, file)

    print("\nTraining completed successfully!")
    print("Model saved:", model_path)
    print("Student mapping saved:", label_path)
    print("Total face images:", len(faces))