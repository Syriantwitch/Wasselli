const mongoose = require("mongoose");

const OrderSchema =
  new mongoose.Schema(
    {
      code: String,

      name: String,

      phone: String,

      location: String,

      details: String,

      status: {
        type: String,
        default: "جديد",
      },

      driver: {
        type: String,
        default: "",
      },

      store: {
        type: String,
        default: "",
      },

      paymentMethod: {
        type: String,
        default: "cash",
      },

      paymentStatus: {
        type: String,
        default: "pending",
      },

      orderTotal: {
        type: Number,
        default: 0,
      },

      deliveryPrice: {
        type: Number,
        default: 0,
      },

      driverCost: {
        type: Number,
        default: 0,
      },

      driverDebtAmount: {
        type: Number,
        default: 0,
      },

      customerLocation: {
        lat: Number,
        lng: Number,
      },

      createdAt: {
        type: Date,
        default: Date.now,
      },
    },
    {
      versionKey: false,
    }
  );

module.exports =
  mongoose.model(
    "Order",
    OrderSchema
  );