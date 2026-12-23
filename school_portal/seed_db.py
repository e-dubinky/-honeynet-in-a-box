import os
from dotenv import load_dotenv
from pymongo import MongoClient

# Load MONGO_URI from the .env file in the root directory
load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "")
if not MONGO_URI:
    raise RuntimeError("MONGO_URI is missing in .env")

client = MongoClient(MONGO_URI)

# Two logically separated databases inside the same Atlas cluster
real_db = client["school_real"]
decoy_db = client["school_decoy"]

# Clear old demo data before seeding (safe to re-run)
for db in (real_db, decoy_db):
    db["students"].delete_many({})
    db["teachers"].delete_many({})
    db["schedule"].delete_many({})

# --- REAL DATA (shown only to authorized staff) ---
real_students = [
    {"id": "S-101", "name": "Noa Cohen", "grade": "Grade 4A", "parent_name": "Avi Cohen", "parent_phone": "050-1234567", "address": "Herzl St 12, Tel Aviv"},
    {"id": "S-102", "name": "Daniel Levy", "grade": "Grade 4A", "parent_name": "Michal Levy", "parent_phone": "052-7654321", "address": "Ben Gurion Blvd 45, Modiin"},
    {"id": "S-103", "name": "Tamar Mizrahi", "grade": "Grade 5B", "parent_name": "Yossi Mizrahi", "parent_phone": "054-9876543", "address": "HaNasi St 8, Jerusalem"},
    {"id": "S-104", "name": "Itai Sharon", "grade": "Grade 3A", "parent_name": "Dana Sharon", "parent_phone": "053-3322110", "address": "Begin Rd 14, Rishon LeZion"},
]

real_teachers = [
    {"id": "T-201", "name": "Ronit Shamir", "subject": "Homeroom (4A) · Math", "phone": "050-1112233", "room": "104"},
    {"id": "T-202", "name": "Eitan Barak", "subject": "Science & Nature", "phone": "052-4445566", "room": "Lab 1"},
    {"id": "T-203", "name": "Shira Golan", "subject": "English & Reading", "phone": "054-7778899", "room": "108"},
    {"id": "T-204", "name": "Liat Mor", "subject": "Art & Crafts", "phone": "050-9988776", "room": "Studio"},
]

real_schedule = [
    {"day": "Sunday", "hour": "08:00", "subject": "Homeroom & Reading", "teacher": "Ronit Shamir", "room": "104"},
    {"day": "Sunday", "hour": "09:00", "subject": "Mathematics", "teacher": "Ronit Shamir", "room": "104"},
    {"day": "Sunday", "hour": "10:15", "subject": "Science & Nature", "teacher": "Eitan Barak", "room": "Lab 1"},
    {"day": "Monday", "hour": "09:00", "subject": "English", "teacher": "Shira Golan", "room": "108"},
    {"day": "Tuesday", "hour": "11:00", "subject": "Art & Crafts", "teacher": "Liat Mor", "room": "Studio"},
]

# --- DECOY DATA (transparently served to blacklisted attackers) ---
decoy_students = [
    {"id": "S-101", "name": "Maya Avraham", "grade": "Grade 4A", "parent_name": "Rami Avraham", "parent_phone": "055-0001122", "address": "Fake St 1, Demo City"},
    {"id": "S-102", "name": "Omer Katz", "grade": "Grade 4A", "parent_name": "Dana Katz", "parent_phone": "055-0003344", "address": "Sample Ave 9, Test Town"},
    {"id": "S-103", "name": "Lior Peretz", "grade": "Grade 5B", "parent_name": "Gali Peretz", "parent_phone": "055-0005566", "address": "Mock Rd 77, Nowhere"},
    {"id": "S-104", "name": "Yael Ben", "grade": "Grade 3A", "parent_name": "Eli Ben", "parent_phone": "055-0007788", "address": "Test Blvd 2, Demo Town"},
]

decoy_teachers = [
    {"id": "T-201", "name": "Alex Mor", "subject": "Homeroom (4A) · Math", "phone": "055-1110000", "room": "999"},
    {"id": "T-202", "name": "Eli Tal", "subject": "Science & Nature", "phone": "055-2220000", "room": "Lab 0"},
    {"id": "T-203", "name": "Neta Gal", "subject": "English & Reading", "phone": "055-3330000", "room": "001"},
    {"id": "T-204", "name": "Tami Or", "subject": "Art & Crafts", "phone": "055-4440000", "room": "000"},
]

decoy_schedule = [
    {"day": "Sunday", "hour": "08:00", "subject": "Homeroom & Reading", "teacher": "Alex Mor", "room": "999"},
    {"day": "Sunday", "hour": "09:00", "subject": "Mathematics", "teacher": "Alex Mor", "room": "999"},
    {"day": "Sunday", "hour": "10:15", "subject": "Science & Nature", "teacher": "Eli Tal", "room": "Lab 0"},
    {"day": "Monday", "hour": "09:00", "subject": "English", "teacher": "Neta Gal", "room": "001"},
    {"day": "Tuesday", "hour": "11:00", "subject": "Art & Crafts", "teacher": "Tami Or", "room": "000"},
]

# Insert data
real_db["students"].insert_many(real_students)
real_db["teachers"].insert_many(real_teachers)
real_db["schedule"].insert_many(real_schedule)

decoy_db["students"].insert_many(decoy_students)
decoy_db["teachers"].insert_many(decoy_teachers)
decoy_db["schedule"].insert_many(decoy_schedule)

print("[SEED] Successfully populated school_real and school_decoy databases!")