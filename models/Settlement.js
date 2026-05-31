const mongoose = require("mongoose");

const SettlementSchema = new mongoose.Schema(
  {
    driverId: String,
    driverName: String,

    amount: {
      type: Number,
      default: 0,
    },

    method: {
      type: String,
      default: "shamcash",
    },

    reference: String,

    status: {
      type: String,
      default: "pending",
    },

    reviewedAt: Date,
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model("Settlement", SettlementSchema);