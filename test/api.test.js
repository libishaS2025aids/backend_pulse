import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";

process.env.JWT_SECRET = "pulseworks-jest-test-secret";

const userModel = {
  findOne: jest.fn(),
  countDocuments: jest.fn(),
  create: jest.fn(),
  findById: jest.fn()
};
const taskModel = { find: jest.fn(), create: jest.fn() };
const activityModel = { find: jest.fn() };
const notificationModel = {};
const messageModel = {};
const recordActivity = jest.fn().mockResolvedValue(null);

jest.unstable_mockModule("../src/models/User.js", () => ({ default: userModel }));
jest.unstable_mockModule("../src/models/Task.js", () => ({ default: taskModel }));
jest.unstable_mockModule("../src/models/Activity.js", () => ({ default: activityModel }));
jest.unstable_mockModule("../src/models/Notification.js", () => ({ default: notificationModel }));
jest.unstable_mockModule("../src/models/Message.js", () => ({ default: messageModel }));
jest.unstable_mockModule("../src/utils/activity.js", () => ({ recordActivity }));
jest.unstable_mockModule("../src/utils/logger.js", () => ({
  default: { info: jest.fn(), error: jest.fn() }
}));
jest.unstable_mockModule("../src/config/cloudinary.js", () => ({ default: {} }));

const { default: app } = await import("../src/app.js");

const testUser = {
  _id: "507f1f77bcf86cd799439011",
  name: "Test User",
  email: "test@example.com",
  role: "admin",
  isActive: true
};
const testTasks = [
  { _id: "task-1", title: "First task", status: "Pending", priority: "High" },
  { _id: "task-2", title: "Second task", status: "Completed", priority: "Low" }
];
const testActivities = [
  { _id: "activity-1", userName: "Test User", action: "Created task", details: "First task" }
];

function authCookie() {
  const token = jwt.sign({ id: testUser._id }, process.env.JWT_SECRET);
  return `token=${token}`;
}

beforeEach(() => {
  jest.clearAllMocks();
  userModel.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue(testUser)
  });
});

describe("Authentication APIs", () => {
  test("accepts requests forwarded through the production proxy", async () => {
    const response = await request(app)
      .get("/")
      .set("X-Forwarded-For", "203.0.113.10");

    expect(response.status).toBe(200);
    expect(response.text).toBe("PulseWorks AI API is running");
  });

  test("allows the deployed frontend to make credentialed API requests", async () => {
    const response = await request(app)
      .options("/api/auth/register")
      .set("Origin", "https://pulsework-ai-two.vercel.app")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("https://pulsework-ai-two.vercel.app");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  test("registers a valid user and sets an authentication cookie", async () => {
    userModel.findOne.mockResolvedValue(null);
    userModel.countDocuments.mockResolvedValue(0);
    userModel.create.mockResolvedValue(testUser);

    const response = await request(app).post("/api/auth/register").send({
      name: " Test User ",
      email: "TEST@example.com",
      password: "Password123"
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: "Test User",
      email: "test@example.com",
      role: "admin"
    });
    expect(response.headers["set-cookie"][0]).toContain("token=");
  });

  test("rejects an invalid registration request", async () => {
    const response = await request(app).post("/api/auth/register").send({
      name: " ",
      email: "test@example.com",
      password: "short"
    });

    expect(response.status).toBe(400);
    expect(userModel.create).not.toHaveBeenCalled();
  });

  test("logs in valid credentials and rejects invalid credentials", async () => {
    const passwordHash = await bcrypt.hash("Password123", 4);
    userModel.findOne.mockResolvedValueOnce({ ...testUser, password: passwordHash })
      .mockResolvedValueOnce(null);

    const validResponse = await request(app).post("/api/auth/login").send({
      email: "TEST@example.com",
      password: "Password123"
    });
    const invalidResponse = await request(app).post("/api/auth/login").send({
      email: "unknown@example.com",
      password: "wrong"
    });

    expect(validResponse.status).toBe(200);
    expect(validResponse.body.user.email).toBe(testUser.email);
    expect(validResponse.headers["set-cookie"][0]).toContain("token=");
    expect(invalidResponse.status).toBe(401);
  });
});

describe("Dashboard and analytics data APIs", () => {
  test("returns dashboard tasks and status-filtered analytics data for an authenticated user", async () => {
    taskModel.find.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockResolvedValue(testTasks)
    });

    const response = await request(app)
      .get("/api/tasks?status=Completed")
      .set("Cookie", authCookie());

    expect(response.status).toBe(200);
    expect(response.body.tasks).toEqual(testTasks);
    expect(taskModel.find).toHaveBeenCalledWith({ status: "Completed" });
  });

  test("rejects unauthenticated dashboard and activity-feed requests", async () => {
    const taskResponse = await request(app).get("/api/tasks");
    const activityResponse = await request(app).get("/api/activities");

    expect(taskResponse.status).toBe(401);
    expect(activityResponse.status).toBe(401);
  });

  test("returns dashboard activity data for an authenticated user", async () => {
    activityModel.find.mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue(testActivities)
    });

    const response = await request(app)
      .get("/api/activities")
      .set("Cookie", authCookie());

    expect(response.status).toBe(200);
    expect(response.body.activities).toEqual(testActivities);
  });
});
