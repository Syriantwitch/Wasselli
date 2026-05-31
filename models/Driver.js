const mongoose = require("mongoose");

const DriverSchema = new mongoose.Schema(
  {
    name: String,
    phone: String,
    password: {
      type: String,
      default: "123456",
    },
    area: String,

    balance: {
      type: Number,
      default: 0,
    },

    debtLimit: {
      type: Number,
      default: 200000,
    },

    frozen: {
      type: Boolean,
      default: false,
    },

    active: {
      type: Boolean,
      default: true,
    },

    totalDelivered: {
      type: Number,
      default: 0,
    },

    totalOrders: {
      type: Number,
      default: 0,
    },
	currentLocation: {
  lat: Number,

  lng: Number,

  updatedAt: Date,
},
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model("Driver", DriverSchema);