const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const Order = require("./models/Order");
const Driver = require("./models/Driver");
const Settlement = require("./models/Settlement");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const {
  auth,
  requireRole,
} = require("./middleware/auth");

const app = express();
const server = http.createServer(app);
require("dotenv").config();

const PORT =
  process.env.PORT || 5000;

const MONGO_URI =
  process.env.MONGO_URI;

const io = new Server(server, {
  cors: { origin: "*" },
});

app.use(cors());
app.use(express.json());

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log(
      "MongoDB Connected ✅"
    );
  })
  .catch((err) => {
    console.log(
      "MongoDB Error:",
      err
    );
  });

const DATA_DIR = path.join(__dirname, "data");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR);
}

const FILES = {
  orders: path.join(DATA_DIR, "orders.json"),
  drivers: path.join(DATA_DIR, "drivers.json"),
  settlements: path.join(DATA_DIR, "settlements.json"),
  menus: path.join(DATA_DIR, "menus.json"),
  users: path.join(DATA_DIR, "users.json"),
  stores: path.join(DATA_DIR, "stores.json"),
  storeApps: path.join(DATA_DIR, "storeApps.json"),
};

function ensureFile(file, defaultData = []) {
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(defaultData, null, 2));
  }
}

Object.values(FILES).forEach((file) => ensureFile(file, []));

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return [];
  }
}

function write(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function makeId() {
  return Date.now() + Math.floor(Math.random() * 9999);
}

function makeCode() {
  return "WAS-" + Math.floor(100000 + Math.random() * 900000);
}

function getDriverByNameOrId(drivers, value) {
  return drivers.find(
    (d) => String(d.id) === String(value) || String(d.name) === String(value)
  );
}

function createDriverIfMissing(drivers, driverName) {
  if (!driverName) return null;

  let driver = getDriverByNameOrId(drivers, driverName);

  if (!driver) {
    driver = {
      id: makeId(),
      name: driverName,
      phone: "",
      password: "123456",
      area: "",
      balance: 0,
      debtLimit: 200000,
      frozen: false,
      totalDelivered: 0,
      totalOrders: 0,
      createdAt: new Date().toISOString(),
    };

    drivers.push(driver);
  }

  return driver;
}

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("disconnect", () => {
    console.log("Client disconnected:", socket.id);
  });
});
app.post(
  "/driver-location",
  auth,
  async (req, res) => {
    try {
      if (req.user.role !== "driver") {
        return res.status(403).json({
          message: "غير مصرح",
        });
      }

      const {
        lat,
        lng,
      } = req.body;

      const driver =
        await Driver.findOne({
          name: req.user.name,
        });

      if (!driver) {
        return res.status(404).json({
          message:
            "الدليفري غير موجود",
        });
      }

      driver.currentLocation = {
        lat: Number(lat),
        lng: Number(lng),
        updatedAt: new Date(),
      };

      await driver.save();

      io.emit(
  "driver-location-updated",
  {
    driverName: driver.name,
    lat: Number(lat),
    lng: Number(lng),
    updatedAt: new Date().toISOString(),
  }
);

      res.json({
        success: true,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل تحديث الموقع",
      });
    }
  }
);
app.get("/", (req, res) => {
  res.json({ message: "Wasselli Backend Running ✅" });
});

/* =========================
   ADMIN AUTH
========================= */

app.post("/api/admin/login", async (req, res) => {
  try {
    const { password } = req.body;

    if (String(password) !== String(process.env.ADMIN_PASSWORD)) {
      return res.status(401).json({
        success: false,
        message: "كلمة السر غير صحيحة",
      });
    }

    const token = jwt.sign(
      {
        id: "admin",
        role: "admin",
        name: "Admin",
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "30d",
      }
    );

    res.json({
      success: true,
      token,
      admin: {
        role: "admin",
        name: "Admin",
      },
    });
  } catch (err) {
    console.log(err);

    res.status(500).json({
      success: false,
      message: "فشل تسجيل دخول الأدمن",
    });
  }
});
/* =========================
   USERS
========================= */

app.post("/user-register", (req, res) => {
  const users = read(FILES.users);

  const name = String(
    req.body.name || ""
  ).trim();

  const phone = String(
    req.body.phone || ""
  ).trim();

  const password = String(
    req.body.password || ""
  );

  const address = String(
    req.body.address || ""
  ).trim();

  if (
    !name ||
    !phone ||
    !password
  ) {
    return res.status(400).json({
      success: false,
      message:
        "الاسم والرقم وكلمة السر مطلوبة",
    });
  }

  const exists = users.find(
    (user) =>
      String(user.phone) ===
      String(phone)
  );

  if (exists) {
    return res.status(409).json({
      success: false,
      message:
        "هذا الرقم مسجل مسبقاً",
    });
  }

  const user = {
    id: makeId(),

    name,
    phone,
    password,
    address,

    walletBalance: 0,
    walletPending: 0,
    loyaltyPoints: 0,

    createdAt:
      new Date().toISOString(),
  };

  users.unshift(user);

  write(FILES.users, users);

  res.json({
    success: true,

    token: `user-token-${user.id}`,

    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      address: user.address,

      walletBalance:
        user.walletBalance,

      loyaltyPoints:
        user.loyaltyPoints,
    },
  });
});

app.post("/user-login", (req, res) => {
  const users = read(FILES.users);

  const phone = String(
    req.body.phone || ""
  ).trim();

  const password = String(
    req.body.password || ""
  );

  const user = users.find(
    (item) =>
      String(item.phone) ===
        String(phone) &&
      String(item.password) ===
        String(password)
  );

  if (!user) {
    return res.status(401).json({
      success: false,
      message:
        "رقم الهاتف أو كلمة السر غير صحيحة",
    });
  }

  res.json({
    success: true,

    token: `user-token-${user.id}`,

    user: {
      id: user.id,
      name: user.name,
      phone: user.phone,

      address:
        user.address || "",

      walletBalance: Number(
        user.walletBalance || 0
      ),

      loyaltyPoints: Number(
        user.loyaltyPoints || 0
      ),
    },
  });
});

app.get(
  "/users",
  auth,
  requireRole("admin"),
  (req, res) => {
    const users =
      read(FILES.users);

    res.json(
      users.map((user) => ({
        id: user.id,

        name: user.name,

        phone:
          user.phone,

        address:
          user.address || "",

        walletBalance:
          Number(
            user.walletBalance ||
              0
          ),

        loyaltyPoints:
          Number(
            user.loyaltyPoints ||
              0
          ),

        createdAt:
          user.createdAt,
      }))
    );
  }
);

/* =========================
   STORES
========================= */

app.get(
  "/stores",
  auth,
  requireRole("admin"),
  (req, res) => {
    const stores =
      read(FILES.stores);

    res.json(
      stores.filter(
        (s) =>
          s.active !== false
      )
    );
  }
);

app.get(
  "/store-apps",
  auth,
  requireRole("admin"),
  (req, res) => {
    res.json(
      read(FILES.storeApps)
    );
  }
);

app.post(
  "/store-apps",
  auth,
  requireRole("admin"),
  (req, res) => {
    const apps =
      read(FILES.storeApps);

    const appData = {
      id: makeId(),

      storeName:
        req.body.storeName ||
        "",

      ownerName:
        req.body.ownerName ||
        "",

      phone:
        req.body.phone || "",

      category:
        req.body.category ||
        "",

      location:
        req.body.location ||
        "",

      notes:
        req.body.notes || "",

      status: "pending",

      createdAt:
        new Date().toISOString(),
    };

    apps.unshift(appData);

    write(
      FILES.storeApps,
      apps
    );

    io.emit(
      "store-apps-updated",
      apps
    );

    res.json(appData);
  }
);

app.post(
  "/approve-store/:id",
  auth,
  requireRole("admin"),
  (req, res) => {
    const apps =
      read(FILES.storeApps);

    const stores =
      read(FILES.stores);

    const appIndex =
      apps.findIndex(
        (a) =>
          String(a.id) ===
          String(
            req.params.id
          )
      );

    if (appIndex === -1) {
      return res.status(404).json({
        message:
          "الطلب غير موجود",
      });
    }

    const appData =
      apps[appIndex];

    appData.status =
      "approved";

    const password =
      req.body.password ||
      "123456";

    const store = {
      id: makeId(),

      name:
        appData.storeName,

      ownerName:
        appData.ownerName,

      phone:
        appData.phone,

      password,

      category:
        appData.category,

      location:
        appData.location,

      notes:
        appData.notes,

      active: true,

      createdAt:
        new Date().toISOString(),
    };

    stores.unshift(store);

    write(
      FILES.stores,
      stores
    );

    write(
      FILES.storeApps,
      apps
    );

    io.emit(
      "stores-updated",
      stores
    );

    res.json({
      success: true,
      store,
    });
  }
);

app.post("/store-login", (req, res) => {
  const stores = read(FILES.stores);

  const phone = String(req.body.phone || "").trim();
  const password = String(req.body.password || "");

  const store = stores.find(
    (s) =>
      String(s.phone) === phone &&
      String(s.password) === password
  );

  if (!store) {
    return res.status(401).json({
      success: false,
      message: "بيانات الدخول غير صحيحة",
    });
  }

  if (store.active === false) {
    return res.status(403).json({
      success: false,
      message: "المحل موقوف",
    });
  }

  const token = jwt.sign(
    {
      id: store.id,
      role: "store",
      name: store.name,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "30d",
    }
  );

  res.json({
    success: true,
    token,
    store,
  });
});

/* =========================
   MENUS
========================= */

app.get(
  "/menus",
  auth,
  requireRole("admin"),
  (req, res) => {
    res.json(
      read(FILES.menus)
    );
  }
);

app.post(
  "/menus",
  auth,
  requireRole("admin"),
  (req, res) => {
    const menus =
      read(FILES.menus);

    const item = {
      id: makeId(),

      storeName:
        req.body.storeName ||
        "",

      name:
        req.body.name || "",

      price: Number(
        req.body.price || 0
      ),

      category:
        req.body.category ||
        "",

      image:
        req.body.image || "",

      description:
        req.body.description ||
        "",

      available:
        req.body.available !==
        false,

      date:
        new Date().toLocaleString(
          "ar-SY"
        ),
    };

    menus.unshift(item);

    write(
      FILES.menus,
      menus
    );

    io.emit(
      "menus-updated",
      menus
    );

    res.json(item);
  }
);

app.put(
  "/menus/:id",
  auth,
  requireRole("admin"),
  (req, res) => {
    const menus =
      read(FILES.menus);

    const id = String(
      req.params.id
    );

    const updatedMenus =
      menus.map((item) =>
        String(item.id) === id
          ? {
              ...item,
              ...req.body,

              price:
                req.body.price !==
                undefined
                  ? Number(
                      req.body
                        .price || 0
                    )
                  : item.price,
            }
          : item
      );

    write(
      FILES.menus,
      updatedMenus
    );

    io.emit(
      "menus-updated",
      updatedMenus
    );

    res.json(
      updatedMenus.find(
        (item) =>
          String(item.id) ===
          id
      )
    );
  }
);

app.delete(
  "/menus/:id",
  auth,
  requireRole("admin"),
  (req, res) => {
    const menus =
      read(FILES.menus);

    const id = String(
      req.params.id
    );

    const updatedMenus =
      menus.filter(
        (item) =>
          String(item.id) !==
          id
      );

    write(
      FILES.menus,
      updatedMenus
    );

    io.emit(
      "menus-updated",
      updatedMenus
    );

    res.json({
      success: true,
    });
  }
);

/* =========================
   DRIVERS
========================= */

app.get(
  "/api/drivers",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      res.json(drivers);
    } catch {
      res.status(500).json({
        message:
          "فشل تحميل الدليفريز",
      });
    }
  }
);

app.get(
  "/drivers",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      res.json(drivers);
    } catch {
      res.status(500).json({
        message:
          "فشل تحميل الدليفريز",
      });
    }
  }
);

app.post(
  "/api/drivers",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const hashedPassword =
        await bcrypt.hash(
          req.body.password ||
            "123456",
          10
        );

      const newDriver =
        await Driver.create({
          name:
            req.body.name || "",

          phone:
            req.body.phone || "",

          password:
            hashedPassword,

          area:
            req.body.area || "",

          debtLimit: Number(
            req.body.debtLimit ||
              200000
          ),
        });

      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      io.emit(
        "drivers-updated",
        drivers
      );

      res.json(newDriver);
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل إنشاء الدليفري",
      });
    }
  }
);

app.post(
  "/api/drivers/login",
  async (req, res) => {
    try {
      const {
        phone,
        password,
      } = req.body;

      const driver =
        await Driver.findOne({
          phone: String(phone),
        });

      if (!driver) {
        return res.status(401).json({
          success: false,
          message:
            "رقم الهاتف أو كلمة المرور غير صحيحة",
        });
      }

      const passwordMatch =
        await bcrypt.compare(
          String(password),
          String(driver.password)
        );

      if (!passwordMatch) {
        return res.status(401).json({
          success: false,
          message:
            "رقم الهاتف أو كلمة المرور غير صحيحة",
        });
      }

      if (driver.frozen) {
        return res.status(403).json({
          success: false,
          message:
            "الحساب مجمد بسبب المستحقات",
        });
      }

      const token =
        jwt.sign(
          {
            id: driver._id,
            role: "driver",
            name: driver.name,
          },
          process.env.JWT_SECRET,
          {
            expiresIn: "30d",
          }
        );

      res.json({
        success: true,
        token,
        driver,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        success: false,
        message:
          "فشل تسجيل الدخول",
      });
    }
  }
);

/* =========================
   ORDERS
========================= */
function calculateDistance(
  lat1,
  lon1,
  lat2,
  lon2
) {
  const R = 6371;

  const dLat =
    ((lat2 - lat1) * Math.PI) / 180;

  const dLon =
    ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) *
      Math.sin(dLat / 2) +
    Math.cos(
      (lat1 * Math.PI) / 180
    ) *
      Math.cos(
        (lat2 * Math.PI) / 180
      ) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c =
    2 *
    Math.atan2(
      Math.sqrt(a),
      Math.sqrt(1 - a)
    );

  return R * c;
}
function createOrder(req) {
  const body = req.body;

  const deliveryFee =
    Number(body.deliveryFee) || Number(body.deliveryPrice) || 0;

  const totalPrice = Number(body.totalPrice) || Number(body.orderTotal) || 0;

  const driverCost = Number(body.driverCost || 0);

  const platformDeliveryCommission =
    Number(body.platformDeliveryCommission) ||
    Math.max(0, deliveryFee - driverCost);

  return {
    id: makeId(),
    code: body.code || makeCode(),

    userId: body.userId || "",

    customerName: body.customerName || body.name || "",
    customerPhone: body.customerPhone || body.phone || "",
    address: body.address || body.location || "",

    name: body.name || body.customerName || "",
    phone: body.phone || body.customerPhone || "",
    location: body.location || body.address || "",

    details: body.details || "",
    type: body.type || "طلب من التطبيق",
    store: body.store || body.storeName || "",

    subtotal: Number(body.subtotal || 0),
    discount: Number(body.discount || 0),

    totalPrice,
    orderTotal: totalPrice,

    deliveryDistanceKm: Number(body.deliveryDistanceKm || 0),
    deliveryRatePerKm: Number(body.deliveryRatePerKm || 3000),

    deliveryFee,
    deliveryPrice: deliveryFee,

    driverCost,
    platformDeliveryCommission,
    platformDeliveryPercent: Number(body.platformDeliveryPercent || 25),

    paymentMethod: body.paymentMethod || "cash",
    paymentStatus:
      body.paymentMethod === "shamcash"
        ? "بانتظار التحويل"
        : "دفع كاش عند الاستلام",

    assignedDriverId: body.assignedDriverId || null,
    driver: body.driver || "",

    status: body.status || "جديد",

    driverDebtAdded: false,
    driverDebtAmount: 0,

    createdAt: new Date().toISOString(),
    date: new Date().toLocaleString("ar-SY"),
  };
}

function completeOrderAccounting(order, drivers) {
  if (order.driverDebtAdded) return order;

  const driver = createDriverIfMissing(
    drivers,
    order.driver || order.assignedDriverId
  );

  if (!driver) return order;

  order.status = "تم التسليم";

  if (order.paymentMethod === "cash") {
    const debtAmount = Math.max(
      0,
      Number(order.orderTotal || order.totalPrice || 0) -
        Number(order.driverCost || 0)
    );

    driver.balance = Number(driver.balance || 0) + debtAmount;
    order.driverDebtAmount = debtAmount;
  }

  order.driverDebtAdded = true;
  driver.totalDelivered = Number(driver.totalDelivered || 0) + 1;

  if (driver.balance >= Number(driver.debtLimit || 200000)) {
    driver.frozen = true;
  }

  return order;
}

app.get("/orders", auth, async (req, res) => {
  try {
    const role = req.user.role;

    let orders = await Order.find().sort({
      createdAt: -1,
    });

    // ADMIN
    if (role === "admin") {
      return res.json(orders);
    }

    // STORE
    if (role === "store") {
      orders = orders.filter(
        (o) =>
          String(o.store) ===
          String(req.user.name)
      );

      return res.json(orders);
    }

    // DRIVER
    if (role === "driver") {
      orders = orders.filter(
        (o) =>
          String(o.driver) ===
          String(req.user.name)
      );

      return res.json(orders);
    }

    return res.status(403).json({
      message: "غير مصرح",
    });
  } catch (err) {
    console.log(err);

    res.status(500).json({
      message: "فشل تحميل الطلبات",
    });
  }
});

app.post("/api/orders", auth, async (req, res) => {
  try {
    const role = req.user.role;

    if (role !== "admin" && role !== "store") {
      return res.status(403).json({
        message: "غير مصرح بإنشاء طلب",
      });
    }

    const newOrderData = createOrder(req);

    if (role === "store") {
      newOrderData.store = req.user.name;
      newOrderData.type = "طلب من محل";
    }

    const hasGps =
      newOrderData.customerLocation?.lat &&
      newOrderData.customerLocation?.lng;

    if (hasGps) {
      const drivers = await Driver.find({
        frozen: { $ne: true },
      });

      let nearestDriver = null;
let nearestDistance = Infinity;

drivers.forEach((driver) => {
  if (
    !driver.currentLocation?.lat ||
    !driver.currentLocation?.lng
  ) {
    return;
  }

  const distance =
    calculateDistance(
      Number(
        newOrderData.customerLocation.lat
      ),

      Number(
        newOrderData.customerLocation.lng
      ),

      Number(
        driver.currentLocation.lat
      ),

      Number(
        driver.currentLocation.lng
      )
    );

  if (distance < nearestDistance) {
    nearestDistance = distance;
    nearestDriver = driver;
  }
});

      if (nearestDriver) {
        newOrderData.assignedDriverId = nearestDriver._id;
        newOrderData.driver = nearestDriver.name;
        newOrderData.status = "تم استلام الطلب";

        nearestDriver.totalOrders =
          Number(nearestDriver.totalOrders || 0) + 1;

        await nearestDriver.save();
      }
    }

    const newOrder = await Order.create(newOrderData);

    io.emit("new-order", newOrder);
    io.emit("order-updated", newOrder);

    const orders = await Order.find().sort({
      createdAt: -1,
    });

    io.emit("orders-updated", orders);

    const drivers = await Driver.find().sort({
      createdAt: -1,
    });

    io.emit("drivers-updated", drivers);

    res.json(newOrder);
  } catch (err) {
    console.log(err);

    res.status(500).json({
      message: "فشل إنشاء الطلب",
    });
  }
});


  

app.put("/orders/:id", auth, async (req, res) => {
  try {
    const order = await Order.findById(
      req.params.id
    );

    if (!order) {
      return res.status(404).json({
        message: "الطلب غير موجود",
      });
    }

    const role = req.user.role;

    if (
      role === "store" &&
      String(order.store) !==
        String(req.user.name)
    ) {
      return res.status(403).json({
        message: "لا يمكنك تعديل طلب لا يخص محلك",
      });
    }

    if (
      role === "driver" &&
      String(order.driver) !==
        String(req.user.name)
    ) {
      return res.status(403).json({
        message: "لا يمكنك تعديل طلب لا يخصك",
      });
    }

    if (
      role !== "admin" &&
      role !== "store" &&
      role !== "driver"
    ) {
      return res.status(403).json({
        message: "غير مصرح",
      });
    }

    Object.assign(order, req.body);

    await order.save();

    io.emit("order-updated", order);

    const orders = await Order.find().sort({
      createdAt: -1,
    });

    io.emit("orders-updated", orders);

    res.json(order);
  } catch (err) {
    console.log(err);

    res.status(500).json({
      message: "فشل تحديث الطلب",
    });
  }
});
  

app.delete(
  "/orders/:id",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      await Order.findByIdAndDelete(
        req.params.id
      );

      io.emit(
        "order-deleted",
        req.params.id
      );

      const orders =
        await Order.find().sort({
          createdAt: -1,
        });

      io.emit(
        "orders-updated",
        orders
      );

      res.json({
        success: true,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل حذف الطلب",
      });
    }
  }
);

/* =========================
   ASSIGN / COMPLETE
========================= */

app.post(
  "/api/orders/:id/assign",
  async (req, res) => {
    try {
      const order =
        await Order.findById(
          req.params.id
        );

      if (!order) {
        return res.status(404).json({
          message:
            "الطلب غير موجود",
        });
      }

      const driver =
        await Driver.findById(
          req.body.driverId
        );

      if (!driver) {
        return res.status(404).json({
          message:
            "الدليفري غير موجود",
        });
      }

      if (driver.frozen) {
        return res.status(400).json({
          message:
            "هذا الدليفري مجمد بسبب المستحقات",
        });
      }

      order.assignedDriverId =
        driver._id;

      order.driver =
        driver.name;

      order.status =
        "تم استلام الطلب";

      await order.save();

      driver.totalOrders =
        Number(
          driver.totalOrders || 0
        ) + 1;

      await driver.save();

      io.emit(
        "order-updated",
        order
      );

      const orders =
        await Order.find().sort({
          createdAt: -1,
        });

      io.emit(
        "orders-updated",
        orders
      );

      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      io.emit(
        "drivers-updated",
        drivers
      );

      res.json({
        success: true,
        order,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل تعيين الدليفري",
      });
    }
  }
);

app.post(
  "/api/orders/:id/complete",
  async (req, res) => {
    try {
      const order =
        await Order.findById(
          req.params.id
        );

      if (!order) {
        return res.status(404).json({
          message:
            "الطلب غير موجود",
        });
      }

      const driver =
        await Driver.findOne({
          name: order.driver,
        });

      if (!driver) {
        return res.status(404).json({
          message:
            "الدليفري غير موجود",
        });
      }

      order.status =
        "تم التسليم";

      if (
        !order.driverDebtAdded &&
        order.paymentMethod ===
          "cash"
      ) {
        const debtAmount =
          Math.max(
            0,
            Number(
              order.orderTotal ||
                0
            ) -
              Number(
                order.driverCost ||
                  0
              )
          );

        driver.balance =
          Number(
            driver.balance || 0
          ) + debtAmount;

        order.driverDebtAmount =
          debtAmount;

        order.driverDebtAdded =
          true;
      }

      driver.totalDelivered =
        Number(
          driver.totalDelivered ||
            0
        ) + 1;

      if (
        driver.balance >=
        Number(
          driver.debtLimit ||
            200000
        )
      ) {
        driver.frozen = true;
      }

      await order.save();
      await driver.save();

      io.emit(
        "order-updated",
        order
      );

      const orders =
        await Order.find().sort({
          createdAt: -1,
        });

      io.emit(
        "orders-updated",
        orders
      );

      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      io.emit(
        "drivers-updated",
        drivers
      );

      res.json({
        success: true,
        order,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل إنهاء الطلب",
      });
    }
  }
);

/* =========================
   SETTLEMENTS
========================= */

app.get(
  "/api/settlements",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const settlements =
        await Settlement.find().sort({
          createdAt: -1,
        });

      res.json(settlements);
    } catch {
      res.status(500).json({
        message:
          "فشل تحميل التسديدات",
      });
    }
  }
);

app.post(
  "/api/settlements/request",
  async (req, res) => {
    try {
      const driver =
        await Driver.findById(
          req.body.driverId
        );

      if (!driver) {
        return res.status(404).json({
          message:
            "الدليفري غير موجود",
        });
      }

      const amount =
        Number(
          req.body.amount || 0
        );

      if (amount <= 0) {
        return res.status(400).json({
          message:
            "المبلغ غير صحيح",
        });
      }

      const settlement =
        await Settlement.create({
          driverId:
            driver._id,

          driverName:
            driver.name,

          amount,

          method:
            req.body.method ||
            "shamcash",

          reference:
            req.body.reference ||
            "",
        });

      const settlements =
        await Settlement.find().sort({
          createdAt: -1,
        });

      io.emit(
        "settlements-updated",
        settlements
      );

      res.json({
        success: true,
        settlement,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل طلب التسديد",
      });
    }
  }
);

app.post(
  "/api/settlements/:id/approve",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const settlement =
        await Settlement.findById(
          req.params.id
        );

      if (!settlement) {
        return res.status(404).json({
          message:
            "طلب التسديد غير موجود",
        });
      }

      const driver =
        await Driver.findById(
          settlement.driverId
        );

      if (!driver) {
        return res.status(404).json({
          message:
            "الدليفري غير موجود",
        });
      }

      settlement.status =
        "approved";

      settlement.reviewedAt =
        new Date();

      driver.balance =
        Math.max(
          0,
          Number(
            driver.balance || 0
          ) -
            Number(
              settlement.amount || 0
            )
        );

      if (
        driver.balance <
        Number(
          driver.debtLimit ||
            200000
        )
      ) {
        driver.frozen = false;
      }

      await settlement.save();
      await driver.save();

      const settlements =
        await Settlement.find().sort({
          createdAt: -1,
        });

      io.emit(
        "settlements-updated",
        settlements
      );

      const drivers =
        await Driver.find().sort({
          createdAt: -1,
        });

      io.emit(
        "drivers-updated",
        drivers
      );

      res.json({
        success: true,
        driver,
        settlement,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل قبول التسديد",
      });
    }
  }
);

app.post(
  "/api/settlements/:id/reject",
  auth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const settlement =
        await Settlement.findById(
          req.params.id
        );

      if (!settlement) {
        return res.status(404).json({
          message:
            "الطلب غير موجود",
        });
      }

      settlement.status =
        "rejected";

      settlement.reviewedAt =
        new Date();

      await settlement.save();

      const settlements =
        await Settlement.find().sort({
          createdAt: -1,
        });

      io.emit(
        "settlements-updated",
        settlements
      );

      res.json({
        success: true,
      });
    } catch (err) {
      console.log(err);

      res.status(500).json({
        message:
          "فشل رفض التسديد",
      });
    }
  }
);

/* =========================
   START
========================= */

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Wasselli backend running on http://0.0.0.0:${PORT}`);
});