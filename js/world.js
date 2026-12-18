// -*- coding: utf-8 -*-
/**
 * 楊梅高中・時空新聞廣播總部 3D 場景世界 (Three.js + GSAP)
 * 包含：新聞廣播大樓、校徽紀念塔、多組動態儀表板顯示器、環形時空膠囊陣列（歷年＋未來10年）、
 * 行駛中的 SNG 衛星採訪車、航拍無人機、報紙輪轉印刷工坊與 4 位可互動人物。
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  loadSchoolEmblemTexture,
  createBuildingFacadeTexture,
  createCapsuleBadgeTexture,
  DynamicDisplayManager,
} from "./textures.js";

export class NewsroomWorld {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // 可被射線點擊或懸浮偵測的互動根物件清單
    this.interactables = [];
    this.capsuleMap = new Map(); // key: year (number) -> capsule descriptor
    this.openedYear = null;

    // 動態物件參照
    this.characters = [];
    this.pressRollers = [];
    this.pulseOrbs = [];
    this.sngVan = null;
    this.pressDrone = null;
    this.roofDish = null;
    this.centerEmblemGroup = null;
    this.towerBeaconMat = null;
    this.radioRings = [];

    // 狀態控制
    this.isNightMode = true;
    this.isDroneView = false;
    this.pressBoostTimer = 0;
    this.vanPausedTimer = 0;
    this.vanAngle = 0;
    this.droneAngle = 0;

    // 指標拖曳判定（避免旋轉鏡頭時誤觸點擊）
    this.pointerDownPos = { x: 0, y: 0 };
    this.pointerMoved = false;
    this.hoveredRecord = null;

    this.displays = new DynamicDisplayManager();
    this.emblemTexture = loadSchoolEmblemTexture();

    this._initRenderer();
    this._initCameraAndControls();
    this._initLights();
    this._buildEnvironment();
    this._buildMainBroadcastBuilding();
    this._buildAnchorStudioAndDashboards();
    this._buildPrintingPavilion();
    this._buildNewsstandAndPark();
    this._buildCenterEmblemMonument();
    this._buildSngVan();
    this._buildPressDrone();
    this._buildCharacters();

    this.capsulesGroup = new THREE.Group();
    this.scene.add(this.capsulesGroup);

    this._bindEvents();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);
  }

  _computeResponsivePanorama(aspect) {
    if (aspect < 0.72) {
      // 手機直向：加寬 FOV 並拉遠全景鏡頭，完整呈現新聞大樓、雙圈膠囊與環場採訪車
      return {
        fov: 58,
        pos: new THREE.Vector3(0, 26.5, 68),
        target: new THREE.Vector3(0, 4.5, -3.5),
      };
    }
    if (aspect < 1.08) {
      // 平板直向或近似正方形視窗
      return {
        fov: 53,
        pos: new THREE.Vector3(0, 22.5, 58),
        target: new THREE.Vector3(0, 4.8, -4.5),
      };
    }
    // 桌機、筆電與手機橫向寬螢幕
    return {
      fov: 48,
      pos: new THREE.Vector3(0, 19.5, 51),
      target: new THREE.Vector3(0, 5.2, -5.5),
    };
  }

  _initCameraAndControls() {
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const view = this._computeResponsivePanorama(aspect);
    this.camera = new THREE.PerspectiveCamera(view.fov, aspect, 0.4, 300);
    this.defaultCamPos = view.pos.clone();
    this.defaultTarget = view.target.clone();

    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.82;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.8;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 88;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    // 手機單指旋轉、雙指縮放與平移
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.update();
  }

  _initLights() {
    this.scene.background = new THREE.Color(0x09101d);
    this.scene.fog = new THREE.FogExp2(0x09101d, 0.0085);

    this.hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x1e2436, 0.78);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff0dd, 1.35);
    this.dirLight.position.set(24, 38, 22);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 110;
    const d = 44;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    // 廣場中央梅紅與暖金氣氛補光
    this.plazaPointLight = new THREE.PointLight(0xff4da6, 2.2, 34, 1.4);
    this.plazaPointLight.position.set(0, 7.5, 0);
    this.scene.add(this.plazaPointLight);

    // 導播台攝影棚聚光燈
    this.studioSpot = new THREE.SpotLight(0xfff5e4, 3.2, 40, Math.PI / 5, 0.45, 1.2);
    this.studioSpot.position.set(0, 14, -9);
    this.studioSpot.target.position.set(0, 2, -16.5);
    this.scene.add(this.studioSpot);
    this.scene.add(this.studioSpot.target);
  }

  toggleLightingMode() {
    this.isNightMode = !this.isNightMode;
    if (this.isNightMode) {
      this.scene.background.setHex(0x09101d);
      this.scene.fog.color.setHex(0x09101d);
      this.hemiLight.intensity = 0.78;
      this.dirLight.intensity = 1.35;
      this.dirLight.color.setHex(0xfff0dd);
      this.plazaPointLight.intensity = 2.2;
      this.renderer.toneMappingExposure = 1.12;
    } else {
      // 晨曦晴朗採訪光
      this.scene.background.setHex(0xdbeafe);
      this.scene.fog.color.setHex(0xdbeafe);
      this.hemiLight.intensity = 1.45;
      this.dirLight.intensity = 2.3;
      this.dirLight.color.setHex(0xffffff);
      this.plazaPointLight.intensity = 0.9;
      this.renderer.toneMappingExposure = 1.05;
    }
    return this.isNightMode;
  }

  _registerInteractable(object3d, meta) {
    object3d.userData.interactMeta = meta;
    this.interactables.push(object3d);
  }

  _buildEnvironment() {
    // 大地基底
    const groundGeo = new THREE.CircleGeometry(95, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.88,
      metalness: 0.12,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 外環 SNG 採訪車柏油環道 (半徑 21 ~ 25.5)
    const roadGeo = new THREE.RingGeometry(20.6, 25.6, 72);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.92,
      metalness: 0.08,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.02;
    road.receiveShadow = true;
    this.scene.add(road);

    // 車道虛線標線
    const dashCount = 40;
    const dashGeo = new THREE.PlaneGeometry(1.1, 0.16);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (let i = 0; i < dashCount; i++) {
      const ang = (i / dashCount) * Math.PI * 2;
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = -ang + Math.PI / 2;
      dash.position.set(Math.cos(ang) * 23.1, 0.035, Math.sin(ang) * 23.1);
      this.scene.add(dash);
    }

    // 中央時空膠囊圓形廣場石材平台
    const plazaBase = new THREE.Mesh(
      new THREE.CylinderGeometry(18.8, 19.4, 0.36, 64),
      new THREE.MeshStandardMaterial({
        color: 0x1a2438,
        roughness: 0.45,
        metalness: 0.35,
      })
    );
    plazaBase.position.y = 0.18;
    plazaBase.receiveShadow = true;
    this.scene.add(plazaBase);

    // 內外時空軌道發光金屬環
    const innerTrack = new THREE.Mesh(
      new THREE.RingGeometry(9.55, 9.85, 64),
      new THREE.MeshBasicMaterial({ color: 0xee2b88, side: THREE.DoubleSide })
    );
    innerTrack.rotation.x = -Math.PI / 2;
    innerTrack.position.y = 0.38;
    this.scene.add(innerTrack);

    const outerTrack = new THREE.Mesh(
      new THREE.RingGeometry(14.55, 14.8, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    outerTrack.rotation.x = -Math.PI / 2;
    outerTrack.position.y = 0.38;
    this.scene.add(outerTrack);

    // 廣場四周現代景觀路燈
    const lampAngles = [0.35, 0.95, 2.19, 2.79, 3.65, 5.75];
    lampAngles.forEach((ang) => {
      const lx = Math.cos(ang) * 19.8;
      const lz = Math.sin(ang) * 19.8;
      const pole = new THREE.Group();
      pole.position.set(lx, 0, lz);

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.13, 5.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 })
      );
      post.position.y = 2.6;
      post.castShadow = true;
      pole.add(post);

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 14, 14),
        new THREE.MeshBasicMaterial({ color: 0xffe4b5 })
      );
      bulb.position.y = 5.3;
      pole.add(bulb);

      this.scene.add(pole);
    });
  }

  /**
   * 建立北側主建築：楊梅高中新聞廣播總部大樓、外牆動態新聞跑馬燈、立體校徽與屋頂轉播塔
   */
  _buildMainBroadcastBuilding() {
    const bldg = new THREE.Group();
    bldg.position.set(0, 0, -29.5);

    const facadeTex = createBuildingFacadeTexture();
    facadeTex.repeat.set(3, 2);

    // 主樓體
    const mainBody = new THREE.Mesh(
      new THREE.BoxGeometry(28, 15.5, 10),
      new THREE.MeshStandardMaterial({
        map: facadeTex,
        roughness: 0.35,
        metalness: 0.45,
      })
    );
    mainBody.position.y = 7.75;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    bldg.add(mainBody);

    // 左右側翼弧形媒體塔
    [-16.2, 16.2].forEach((xPos) => {
      const wing = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.5, 13, 24),
        new THREE.MeshStandardMaterial({
          map: facadeTex,
          roughness: 0.32,
          metalness: 0.5,
        })
      );
      wing.position.set(xPos, 6.5, 1.2);
      wing.castShadow = true;
      bldg.add(wing);

      const wingCap = new THREE.Mesh(
        new THREE.CylinderGeometry(4.35, 4.35, 0.45, 24),
        new THREE.MeshStandardMaterial({
          color: 0xc80064,
          emissive: 0x6e0037,
          roughness: 0.2,
        })
      );
      wingCap.position.set(xPos, 13.15, 1.2);
      bldg.add(wingCap);
    });

    // 大樓外牆巨型 LED 動態新聞跑馬燈牆
    const tickerBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(26.8, 2.5),
      new THREE.MeshBasicMaterial({ map: this.displays.tickerTexture })
    );
    tickerBoard.position.set(0, 11.4, 5.08);
    bldg.add(tickerBoard);

    // 跑馬燈金屬邊框
    const tickerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(27.3, 2.85, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.25 })
    );
    tickerFrame.position.set(0, 11.4, 4.9);
    bldg.add(tickerFrame);

    // 大樓正上方：楊梅高中校徽立體背光牌樓（載入真實 校徽.jpg）
    const crestGroup = new THREE.Group();
    crestGroup.position.set(0, 17.6, 4.5);

    const crestBack = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 5.2, 0.55),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.25,
        metalness: 0.1,
      })
    );
    crestGroup.add(crestBack);

    const crestTrim = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 5.6, 0.4),
      new THREE.MeshStandardMaterial({
        color: 0xc80064,
        emissive: 0x7a003c,
        roughness: 0.25,
        metalness: 0.5,
      })
    );
    crestTrim.position.z = -0.12;
    crestGroup.add(crestTrim);

    const crestFace = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.8),
      new THREE.MeshBasicMaterial({ map: this.emblemTexture })
    );
    crestFace.position.z = 0.29;
    crestGroup.add(crestFace);

    this._registerInteractable(crestGroup, {
      type: "emblem",
      tag: "楊梅高中校徽",
      title: "桃園市立楊梅高級中等學校",
      sub: "點擊鳴響梅高鐘聲並檢視典藏總覽",
    });
    bldg.add(crestGroup);

    // 屋頂右側：旋轉衛星轉播雷達碟盤
    const dishBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.4, 1.8, 16),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 })
    );
    dishBase.position.set(9.5, 16.4, 0);
    bldg.add(dishBase);

    this.roofDish = new THREE.Group();
    this.roofDish.position.set(9.5, 17.6, 0);
    const dishBowl = new THREE.Mesh(
      new THREE.SphereGeometry(2.3, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.55,
        roughness: 0.28,
        side: THREE.DoubleSide,
      })
    );
    dishBowl.rotation.x = Math.PI * 0.72;
    this.roofDish.add(dishBowl);

    const dishNeedle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1.7, 8),
      new THREE.MeshStandardMaterial({ color: 0xc80064 })
    );
    dishNeedle.rotation.x = -Math.PI * 0.28;
    dishNeedle.position.set(0, 0.7, 0.7);
    this.roofDish.add(dishNeedle);
    bldg.add(this.roofDish);

    // 屋頂左側：高聳廣播電波發射鐵塔 + 閃爍信標 + 擴散電波環
    const towerGroup = new THREE.Group();
    towerGroup.position.set(-9.8, 15.5, 0);

    const towerLattice = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 1.35, 11, 4, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        wireframe: true,
        metalness: 0.5,
      })
    );
    towerLattice.position.y = 5.5;
    towerGroup.add(towerLattice);

    const towerMast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.22, 12.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.7, roughness: 0.2 })
    );
    towerMast.position.y = 6.1;
    towerGroup.add(towerMast);

    this.towerBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2e55 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 14), this.towerBeaconMat);
    beacon.position.y = 12.4;
    towerGroup.add(beacon);

    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.7, 0.045, 8, 32),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.7,
        })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 12.4;
      ring.userData.phase = i / 3;
      towerGroup.add(ring);
      this.radioRings.push(ring);
    }

    bldg.add(towerGroup);

    // 氣動新聞傳輸透明能量管（從大樓連接到中央時空膠囊廣場）
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 6.2, -24.2),
      new THREE.Vector3(0, 4.2, -14.0),
      new THREE.Vector3(0, 0.8, -5.0),
      new THREE.Vector3(0, 0.6, 0),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 40, 0.22, 12, false);
    const tubeMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.3,
      roughness: 0.1,
      transmission: 0.6,
    });
    const pneumaticTube = new THREE.Mesh(tubeGeo, tubeMat);
    this.scene.add(pneumaticTube);

    // 管道中流動的新聞光膠囊粒子
    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 12),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff4da6 : 0xfbbf24 })
      );
      orb.userData.curve = curve;
      orb.userData.offset = i * 0.25;
      this.scene.add(orb);
      this.pulseOrbs.push(orb);
    }

    this.scene.add(bldg);
  }

  /**
   * 建立戶外新聞導播台、巨型主螢幕與三座立體動態儀表板
   */
  _buildAnchorStudioAndDashboards() {
    const studio = new THREE.Group();
    studio.position.set(0, 0.36, -18.5);

    // 導播舞台底座
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(7.6, 8.2, 0.55, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.4 })
    );
    stage.position.y = 0.28;
    stage.receiveShadow = true;
    studio.add(stage);

    // 舞台發光梅紅邊條
    const stageRim = new THREE.Mesh(
      new THREE.TorusGeometry(7.9, 0.07, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xee2b88 })
    );
    stageRim.rotation.x = Math.PI / 2;
    stageRim.position.y = 0.56;
    studio.add(stageRim);

    // 主播弧形播報桌
    const desk = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.1, 1.05, 24, 1, false, -Math.PI * 0.38, Math.PI * 0.76),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    desk.position.set(0, 1.08, 1.4);
    desk.castShadow = true;
    studio.add(desk);

    // 主播桌正面校徽飾板
    const deskLogo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.05),
      new THREE.MeshBasicMaterial({ map: this.emblemTexture })
    );
    deskLogo.position.set(0, 1.1, 3.68);
    studio.add(deskLogo);

    // 主播後方巨型主導播電視牆
    const mainScreenGroup = new THREE.Group();
    mainScreenGroup.position.set(0, 4.3, -3.2);

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 5.5, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.2 })
    );
    screenFrame.castShadow = true;
    mainScreenGroup.add(screenFrame);

    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(10.3, 5.05),
      new THREE.MeshBasicMaterial({ map: this.displays.mainScreenTexture })
    );
    screenFace.position.z = 0.19;
    mainScreenGroup.add(screenFace);

    this._registerInteractable(mainScreenGroup, {
      type: "dashboard",
      boardId: "main",
      tag: "主導播電視牆",
      title: "梅高新聞直播主控螢幕",
      sub: "點擊聚焦檢視新聞導播室與即時儀表板",
    });
    studio.add(mainScreenGroup);

    // 左側立體儀表板：歷年新聞剪輯收錄量柱狀統計儀表
    const chartStand = this._createDashboardStand(
      this.displays.chartTexture,
      4.4,
      2.8,
      0xee2b88
    );
    chartStand.position.set(-8.2, 2.7, -1.2);
    chartStand.rotation.y = 0.36;
    this._registerInteractable(chartStand, {
      type: "dashboard",
      boardId: "chart",
      tag: "統計儀表板",
      title: "歷年新聞剪輯收錄量頻譜儀",
      sub: "即時呈現 2009 年至今各年度新聞 PDF 典藏數量",
    });
    studio.add(chartStand);

    // 右側立體儀表板 1：SNG 採訪車與航拍機定位雷達螢幕
    const radarStand = this._createDashboardStand(
      this.displays.radarTexture,
      3.3,
      3.3,
      0x38bdf8
    );
    radarStand.position.set(7.8, 2.8, -1.5);
    radarStand.rotation.y = -0.34;
    this._registerInteractable(radarStand, {
      type: "dashboard",
      boardId: "radar",
      tag: "遙測雷達顯示器",
      title: "SNG 採訪車 & 航拍無人機定位雷達",
      sub: "即時追蹤場內移動採訪車與空中航拍機方位",
    });
    studio.add(radarStand);

    // 右側立體儀表板 2：廣播聲波示波器與輪轉印報機轉速錶
    const gaugeStand = this._createDashboardStand(
      this.displays.gaugeTexture,
      4.2,
      2.2,
      0xfbbf24
    );
    gaugeStand.position.set(11.6, 2.3, 1.4);
    gaugeStand.rotation.y = -0.58;
    this._registerInteractable(gaugeStand, {
      type: "dashboard",
      boardId: "gauge",
      tag: "工程監控儀表",
      title: "廣播音頻示波器 & 輪轉印報機轉速錶",
      sub: "點擊可加速輪轉印報機運轉！",
    });
    studio.add(gaugeStand);

    this.scene.add(studio);
  }

  _createDashboardStand(texture, width, height, rimColor) {
    const group = new THREE.Group();

    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.3, height + 0.3, 0.22),
      new THREE.MeshStandardMaterial({
        color: 0x111827,
        metalness: 0.75,
        roughness: 0.25,
      })
    );
    backing.castShadow = true;
    group.add(backing);

    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.38, height + 0.38, 0.14),
      new THREE.MeshBasicMaterial({ color: rimColor })
    );
    rim.position.z = -0.06;
    group.add(rim);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: texture })
    );
    screen.position.z = 0.12;
    group.add(screen);

    // 支撐立柱
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 2.6, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.2 })
    );
    leg.position.y = -height / 2 - 1.1;
    group.add(leg);

    return group;
  }

  /**
   * 建立東側：透明玻璃報紙輪轉印刷工坊（內部滾筒與紙帶持續運轉！）
   */
  _buildPrintingPavilion() {
    const pressGroup = new THREE.Group();
    pressGroup.position.set(25.5, 0, -9.5);
    pressGroup.rotation.y = -0.42;

    // 工坊基座與屋頂
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 0.4, 6.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    floor.position.y = 0.2;
    floor.receiveShadow = true;
    pressGroup.add(floor);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(9.8, 0.35, 6.7),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 })
    );
    roof.position.y = 5.4;
    roof.castShadow = true;
    pressGroup.add(roof);

    // 透明玻璃櫥窗外罩
    const glassShell = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 4.8, 6.0),
      new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.2,
        roughness: 0.08,
        metalness: 0.1,
      })
    );
    glassShell.position.y = 2.8;
    pressGroup.add(glassShell);

    // 內部多組運轉中的新聞紙捲滾筒
    const rollerPositions = [
      [-2.6, 1.5],
      [-2.6, 3.1],
      [0, 1.8],
      [0, 3.3],
      [2.5, 1.6],
    ];
    rollerPositions.forEach(([rx, ry], idx) => {
      const roller = new THREE.Group();
      roller.position.set(rx, ry, 0);

      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 3.6, 20),
        new THREE.MeshStandardMaterial({
          color: idx % 2 === 0 ? 0xf8fafc : 0xcbd5e1,
          roughness: 0.55,
        })
      );
      drum.rotation.x = Math.PI / 2;
      roller.add(drum);

      // 滾筒軸心條紋（讓旋轉肉眼清晰可見）
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.42, 0.18, 3.7),
        new THREE.MeshStandardMaterial({ color: 0xc80064 })
      );
      roller.add(stripe);

      roller.userData.dir = idx % 2 === 0 ? 1 : -1;
      pressGroup.add(roller);
      this.pressRollers.push(roller);
    });

    // 連續印刷紙帶
    const webMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      side: THREE.DoubleSide,
      roughness: 0.7,
    });
    const webRibbon = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.2), webMat);
    webRibbon.position.set(0, 2.45, 0);
    webRibbon.rotation.x = Math.PI * 0.42;
    pressGroup.add(webRibbon);

    this._registerInteractable(pressGroup, {
      type: "press",
      tag: "報紙輪轉印刷工坊",
      title: "梅高號外輪轉印報機",
      sub: "滾筒持續運轉中・點擊加速趕印校園新聞號外！",
    });

    this.scene.add(pressGroup);
  }

  /**
   * 建立西側：新聞閱報亭與校園梅樹綠意角落
   */
  _buildNewsstandAndPark() {
    const kiosk = new THREE.Group();
    kiosk.position.set(-24.5, 0, -8.5);
    kiosk.rotation.y = 0.48;

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.35, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    base.position.y = 0.18;
    kiosk.add(base);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.45, 5.0),
      new THREE.MeshStandardMaterial({ color: 0xc80064, roughness: 0.35 })
    );
    canopy.position.y = 3.8;
    canopy.castShadow = true;
    kiosk.add(canopy);

    // 四根支柱
    [
      [-2.8, -1.8],
      [2.8, -1.8],
      [-2.8, 1.8],
      [2.8, 1.8],
    ].forEach(([px, pz]) => {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 3.6, 10),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6 })
      );
      col.position.set(px, 1.9, pz);
      kiosk.add(col);
    });

    // 報架與微縮報紙夾
    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.1, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
    );
    rack.position.set(0, 1.35, -0.8);
    rack.castShadow = true;
    kiosk.add(rack);

    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        const paper = new THREE.Mesh(
          new THREE.BoxGeometry(0.78, 0.68, 0.08),
          new THREE.MeshStandardMaterial({ color: (r + c) % 2 === 0 ? 0xf8fafc : 0xfef3c7 })
        );
        paper.position.set(-1.35 + c * 0.9, 1.05 + r * 0.82, -0.3);
        paper.rotation.x = -0.2;
        kiosk.add(paper);
      }
    }

    this._registerInteractable(kiosk, {
      type: "kiosk",
      tag: "校園閱報亭",
      title: "梅高紙本剪報陳列亭",
      sub: "點擊隨機抽閱一顆歷史年份時空膠囊",
    });

    this.scene.add(kiosk);

    // 栽種象徵楊梅高中的梅花景觀樹群
    const treeCoords = [
      [-28, 4],
      [-27, 13],
      [28, 5],
      [27, 13],
      [-19, -24],
      [19, -24],
    ];
    treeCoords.forEach(([tx, tz], i) => {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.36, 2.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 })
      );
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      tree.add(trunk);

      // 梅花粉白樹冠與翠綠樹冠交錯
      const isPlumBlossom = i % 2 === 0;
      const crownColor = isPlumBlossom ? 0xf472b6 : 0x2dd4bf;
      [
        [0, 3.1, 0, 1.55],
        [-0.85, 2.6, 0.5, 1.1],
        [0.85, 2.7, -0.4, 1.15],
      ].forEach(([cx, cy, cz, cr]) => {
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(cr, 1),
          new THREE.MeshStandardMaterial({
            color: crownColor,
            roughness: 0.75,
          })
        );
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        tree.add(crown);
      });

      this.scene.add(tree);
    });
  }

  /**
   * 建立廣場正中央：楊梅高中校徽全息旋轉紀念碑（載入真實 校徽.jpg）
   */
  _buildCenterEmblemMonument() {
    const pedestal = new THREE.Group();
    pedestal.position.set(0, 0.36, 0);

    const step1 = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.6, 0.45, 32),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.3 })
    );
    step1.position.y = 0.22;
    step1.receiveShadow = true;
    pedestal.add(step1);

    const step2 = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.5, 0.7, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.25 })
    );
    step2.position.y = 0.8;
    pedestal.add(step2);

    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.08, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xee2b88 })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.48;
    pedestal.add(glowRing);

    // 緩慢自轉的雙面立體校徽核心
    this.centerEmblemGroup = new THREE.Group();
    this.centerEmblemGroup.position.y = 3.15;

    const frameDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.75, 0.24, 36),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.2,
        metalness: 0.15,
      })
    );
    frameDisc.rotation.x = Math.PI / 2;
    this.centerEmblemGroup.add(frameDisc);

    const outerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.92, 0.1, 14, 48),
      new THREE.MeshStandardMaterial({
        color: 0xc80064,
        emissive: 0x99004d,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    this.centerEmblemGroup.add(outerHalo);

    const frontLogo = new THREE.Mesh(
      new THREE.CircleGeometry(1.58, 36),
      new THREE.MeshBasicMaterial({ map: this.emblemTexture })
    );
    frontLogo.position.z = 0.135;
    this.centerEmblemGroup.add(frontLogo);

    const backLogo = new THREE.Mesh(
      new THREE.CircleGeometry(1.58, 36),
      new THREE.MeshBasicMaterial({ map: this.emblemTexture })
    );
    backLogo.position.z = -0.135;
    backLogo.rotation.y = Math.PI;
    this.centerEmblemGroup.add(backLogo);

    pedestal.add(this.centerEmblemGroup);

    this._registerInteractable(pedestal, {
      type: "emblem",
      tag: "時空核心校徽",
      title: "楊梅高中・梅高時空座標核心",
      sub: "環繞此核心排列歷年新聞時空膠囊與未來 10 年預留艙",
    });

    this.scene.add(pedestal);
  }

  /**
   * 根據新聞資料庫動態建立「歷年時空膠囊」與「保留未來 10 年預留膠囊」
   * 當未來雲端硬碟新增年份時，呼叫此方法即可無縫擴充 3D 膠囊陣列！
   */
  rebuildTimeCapsules(archive, futureYearsCount = 10) {
    // 移除舊的膠囊互動物件
    this.interactables = this.interactables.filter(
      (obj) => obj.userData?.interactMeta?.type !== "capsule"
    );
    while (this.capsulesGroup.children.length > 0) {
      const child = this.capsulesGroup.children[0];
      this.capsulesGroup.remove(child);
    }
    this.capsuleMap.clear();

    const yearsList = Array.isArray(archive?.years) ? [...archive.years] : [];
    yearsList.sort((a, b) => a.year - b.year);

    const maxExistingYear =
      yearsList.length > 0
        ? Math.max(...yearsList.map((y) => y.year))
        : new Date().getFullYear();

    // 建立未來 10 年預留膠囊清單
    const futureList = [];
    for (let i = 1; i <= futureYearsCount; i++) {
      const fy = maxExistingYear + i;
      futureList.push({
        year: fy,
        label: `${fy}年`,
        count: 0,
        clips: [],
        isFuture: true,
      });
    }

    // 1. 內環排列歷年典藏時空膠囊（半徑 9.7，預留北側導播台通道視線，呈 300 度環形展開）
    const innerRadius = 9.7;
    const startAngle = -Math.PI * 0.34;
    const endAngle = Math.PI * 1.34;
    const totalInner = Math.max(1, yearsList.length);

    yearsList.forEach((yData, idx) => {
      const t = totalInner === 1 ? 0.5 : idx / (totalInner - 1);
      const angle = startAngle + t * (endAngle - startAngle);
      const x = Math.cos(angle) * innerRadius;
      const z = Math.sin(angle) * innerRadius;

      const capRecord = this._createSingleCapsuleMesh({
        year: yData.year,
        count: yData.count ?? yData.clips?.length ?? 0,
        isFuture: false,
        position: new THREE.Vector3(x, 0.36, z),
      });
      this.capsulesGroup.add(capRecord.root);
      this.capsuleMap.set(yData.year, capRecord);
    });

    // 2. 外環排列保留給未來 10 年之預留時空膠囊（半徑 14.7）
    const outerRadius = 14.7;
    const fStart = -Math.PI * 0.24;
    const fEnd = Math.PI * 1.24;
    const totalFuture = Math.max(1, futureList.length);

    futureList.forEach((fData, idx) => {
      const t = totalFuture === 1 ? 0.5 : idx / (totalFuture - 1);
      const angle = fStart + t * (fEnd - fStart);
      const x = Math.cos(angle) * outerRadius;
      const z = Math.sin(angle) * outerRadius;

      const capRecord = this._createSingleCapsuleMesh({
        year: fData.year,
        count: 0,
        isFuture: true,
        position: new THREE.Vector3(x, 0.36, z),
      });
      this.capsulesGroup.add(capRecord.root);
      this.capsuleMap.set(fData.year, capRecord);
    });

    this.displays.setArchiveData(archive);
    return { existingYears: yearsList, futureYears: futureList };
  }

  _createSingleCapsuleMesh({ year, count, isFuture, position }) {
    const root = new THREE.Group();
    root.position.copy(position);
    // 面向廣場中心微向外，方便正面觀看
    root.lookAt(0, position.y, 0);
    root.rotateY(Math.PI);

    const accentHex = isFuture ? 0x38bdf8 : count > 0 ? 0xee2b88 : 0xe8a838;

    // 金屬氣動基座
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 1.04, 0.46, 24),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.75,
        roughness: 0.28,
      })
    );
    base.position.y = 0.23;
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    // 基座狀態發光環
    const ringMat = new THREE.MeshBasicMaterial({ color: accentHex });
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.055, 10, 32), ringMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.46;
    root.add(baseRing);

    // 艙內核心：歷年膠囊內放立體微縮報紙卷軸束，未來預留膠囊放待機冷光晶體
    const innerCore = new THREE.Group();
    innerCore.position.y = 1.35;

    if (isFuture) {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.36, 0),
        new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          emissive: 0x0284c7,
          wireframe: true,
        })
      );
      innerCore.add(crystal);
    } else {
      const scrollCount = count === 0 ? 1 : Math.min(7, Math.max(2, Math.ceil(count / 7)));
      for (let s = 0; s < scrollCount; s++) {
        const ang = (s / scrollCount) * Math.PI * 2;
        const r = scrollCount === 1 ? 0 : 0.23;
        const scroll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 0.86, 12),
          new THREE.MeshStandardMaterial({
            color: count > 0 ? 0xfef3c7 : 0x64748b,
            roughness: 0.45,
          })
        );
        scroll.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
        scroll.rotation.z = 0.08 * Math.sin(s);

        // 報紙卷軸上的梅紅封條腰帶
        const ribbon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.12, 0.12, 12),
          new THREE.MeshBasicMaterial({ color: accentHex })
        );
        scroll.add(ribbon);
        innerCore.add(scroll);
      }
    }
    root.add(innerCore);

    // 可向上氣動開啟的玻璃艙罩群組 (glassHood)
    const glassHood = new THREE.Group();
    glassHood.position.y = 0;

    const glassCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.74, 1.7, 24, 1, true),
      new THREE.MeshPhysicalMaterial({
        color: isFuture ? 0xbae6fd : 0xffffff,
        transparent: true,
        opacity: isFuture ? 0.26 : 0.34,
        roughness: 0.08,
        metalness: 0.05,
        side: THREE.DoubleSide,
      })
    );
    glassCyl.position.y = 1.31;
    glassHood.add(glassCyl);

    // 膠囊頂部半球金屬封蓋
    const topCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.76, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({
        color: isFuture ? 0x0ea5e9 : 0xc80064,
        metalness: 0.65,
        roughness: 0.25,
      })
    );
    topCap.position.y = 2.16;
    topCap.castShadow = true;
    glassHood.add(topCap);

    const topFinial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.22, 0.22, 16),
      new THREE.MeshBasicMaterial({ color: accentHex })
    );
    topFinial.position.y = 2.95;
    glassHood.add(topFinial);

    root.add(glassHood);

    // 膠囊上方雙面立體年份銘牌顯示器
    const badgeTex = createCapsuleBadgeTexture({ year, count, isFuture });
    const badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        depthTest: true,
      })
    );
    badgeSprite.scale.set(2.2, 1.1, 1);
    badgeSprite.position.y = 3.72;
    root.add(badgeSprite);

    // 隱形擴大點擊碰撞圓柱（讓手機手指與滑鼠極易點選）
    const hitProxy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 4.1, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitProxy.position.y = 2.05;
    root.add(hitProxy);

    this._registerInteractable(root, {
      type: "capsule",
      year,
      count,
      isFuture,
      tag: isFuture ? "未來預留時空膠囊" : "歷年新聞時空膠囊",
      title: `${year} 年新聞時空膠囊`,
      sub: isFuture
        ? `保留供 ${year} 年未來新聞剪輯封存使用`
        : count > 0
        ? `封存 ${count} 則新聞剪輯・點擊開啟艙單`
        : "目前雲端資料夾尚無 PDF・點擊檢視狀態",
    });

    return {
      year,
      isFuture,
      count,
      root,
      glassHood,
      innerCore,
      baseRing,
      badgeSprite,
    };
  }

  /**
   * 點選時空膠囊時的 3D 氣動開艙動畫與鏡頭推進
   */
  focusAndOpenCapsule(year) {
    this.isDroneView = false;

    // 關閉先前開啟的膠囊艙罩
    if (this.openedYear !== null && this.openedYear !== year) {
      const prev = this.capsuleMap.get(this.openedYear);
      if (prev && window.gsap) {
        gsap.to(prev.glassHood.position, { y: 0, duration: 0.55, ease: "power2.inOut" });
        gsap.to(prev.badgeSprite.position, { y: 3.72, duration: 0.55, ease: "power2.inOut" });
      }
    }

    const rec = this.capsuleMap.get(year);
    if (!rec) return;
    this.openedYear = year;

    // 氣動升起透明玻璃艙罩，露出內部微縮報紙卷軸
    if (window.gsap) {
      gsap.to(rec.glassHood.position, { y: 1.25, duration: 0.7, ease: "back.out(1.4)" });
      gsap.to(rec.badgeSprite.position, { y: 4.85, duration: 0.7, ease: "back.out(1.4)" });
    } else {
      rec.glassHood.position.y = 1.25;
      rec.badgeSprite.position.y = 4.85;
    }

    // 計算鏡頭最佳觀賞點（依桌面側邊抽屜或行動端底部抽屜進行 RWD 鏡頭避讓）
    const capPos = rec.root.position.clone();
    const radialDir = new THREE.Vector3(capPos.x, 0, capPos.z).normalize();
    if (radialDir.lengthSq() < 0.01) radialDir.set(0, 0, 1);
    const sideTangent = new THREE.Vector3(-radialDir.z, 0, radialDir.x);

    const isMobileSheet =
      this.container.clientWidth <= 767 && this.container.clientHeight > 520;

    let camDest;
    let lookDest;
    if (isMobileSheet) {
      // 手機直向：抽屜位於下半部，將膠囊置於螢幕上半部正中央
      camDest = capPos.clone().addScaledVector(radialDir, 8.2);
      camDest.y = 4.6;
      lookDest = capPos.clone();
      lookDest.y = 0.55;
    } else {
      // 桌面與橫向模式：抽屜位於右側，讓膠囊落在畫面偏左清晰區
      camDest = capPos
        .clone()
        .addScaledVector(radialDir, 6.8)
        .addScaledVector(sideTangent, 2.2);
      camDest.y = 4.3;
      lookDest = capPos.clone().addScaledVector(sideTangent, 1.15);
      lookDest.y = 2.0;
    }

    this._flyCameraTo(camDest, lookDest, 1.05);
  }

  closeActiveCapsule() {
    if (this.openedYear !== null) {
      const prev = this.capsuleMap.get(this.openedYear);
      if (prev && window.gsap) {
        gsap.to(prev.glassHood.position, { y: 0, duration: 0.5, ease: "power2.inOut" });
        gsap.to(prev.badgeSprite.position, { y: 3.72, duration: 0.5, ease: "power2.inOut" });
      }
      this.openedYear = null;
    }
  }

  goToPanorama() {
    this.isDroneView = false;
    this._flyCameraTo(this.defaultCamPos, this.defaultTarget, 1.15);
  }

  focusVaultOverview() {
    this.isDroneView = false;
    this._flyCameraTo(new THREE.Vector3(0, 16.5, 25.5), new THREE.Vector3(0, 1.8, 1.5), 1.05);
  }

  focusNewsStudio() {
    this.isDroneView = false;
    this._flyCameraTo(new THREE.Vector3(0, 5.8, -6.5), new THREE.Vector3(0, 3.6, -20.5), 1.05);
  }

  toggleDroneCamera() {
    this.isDroneView = !this.isDroneView;
    if (!this.isDroneView) {
      this.goToPanorama();
    }
    return this.isDroneView;
  }

  triggerPressBoost() {
    this.pressBoostTimer = 4.0;
  }

  pauseVanBriefly() {
    this.vanPausedTimer = 4.5;
  }

  _flyCameraTo(posVec, targetVec, duration = 1.0) {
    if (!window.gsap) {
      this.camera.position.copy(posVec);
      this.controls.target.copy(targetVec);
      this.controls.update();
      return;
    }
    gsap.killTweensOf(this.camera.position);
    gsap.killTweensOf(this.controls.target);

    gsap.to(this.camera.position, {
      x: posVec.x,
      y: posVec.y,
      z: posVec.z,
      duration,
      ease: "power3.out",
    });
    gsap.to(this.controls.target, {
      x: targetVec.x,
      y: targetVec.y,
      z: targetVec.z,
      duration,
      ease: "power3.out",
      onUpdate: () => this.controls.update(),
    });
  }

  /**
   * 建立沿外環車道巡迴行駛的「梅高 SNG 衛星新聞採訪車」
   */
  _buildSngVan() {
    const van = new THREE.Group();

    // 車身主體
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.75, 4.4),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    body.position.y = 1.25;
    body.castShadow = true;
    van.add(body);

    // 車身梅紅新聞塗裝腰線
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.26, 0.42, 4.44),
      new THREE.MeshStandardMaterial({ color: 0xc80064, roughness: 0.3 })
    );
    stripe.position.y = 1.05;
    van.add(stripe);

    // 車側校徽貼圖
    [-1.14, 1.14].forEach((sx, idx) => {
      const logo = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 0.9),
        new THREE.MeshBasicMaterial({ map: this.emblemTexture })
      );
      logo.position.set(sx, 1.45, -0.4);
      logo.rotation.y = idx === 0 ? -Math.PI / 2 : Math.PI / 2;
      van.add(logo);
    });

    // 前擋風玻璃
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(1.95, 0.72, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.8 })
    );
    windshield.position.set(0, 1.62, 2.21);
    van.add(windshield);

    // 車頭大燈
    [-0.72, 0.72].forEach((hx) => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lamp.position.set(hx, 0.85, 2.22);
      van.add(lamp);
    });

    // 四顆車輪
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const wheels = [];
    [
      [-1.08, 1.35],
      [1.08, 1.35],
      [-1.08, -1.35],
      [1.08, -1.35],
    ].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      van.add(w);
      wheels.push(w);
    });

    // 車頂持續旋轉的 SNG 衛星通訊碟盤
    const vanDish = new THREE.Group();
    vanDish.position.set(0, 2.45, -0.5);
    const bowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        metalness: 0.5,
        roughness: 0.3,
        side: THREE.DoubleSide,
      })
    );
    bowl.rotation.x = Math.PI * 0.7;
    vanDish.add(bowl);
    van.add(vanDish);

    van.userData.wheels = wheels;
    van.userData.dish = vanDish;

    this._registerInteractable(van, {
      type: "van",
      tag: "移動採訪載具",
      title: "梅高 SNG 衛星新聞採訪車",
      sub: "環場巡弋連線中・點擊鳴笛並檢視即時採訪快訊！",
    });

    this.sngVan = van;
    this.scene.add(van);
  }

  /**
   * 建立空中盤旋的「新聞航拍無人機」
   */
  _buildPressDrone() {
    const drone = new THREE.Group();

    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.26, 0.95),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.5, roughness: 0.25 })
    );
    drone.add(core);

    const gimbal = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.15 })
    );
    gimbal.position.set(0, -0.22, 0.25);
    drone.add(gimbal);

    const rotors = [];
    [
      [-0.68, 0.68],
      [0.68, 0.68],
      [-0.68, -0.68],
      [0.68, -0.68],
    ].forEach(([rx, rz], idx) => {
      const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.95, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155 })
      );
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = Math.atan2(rz, rx);
      arm.position.set(rx * 0.5, 0, rz * 0.5);
      drone.add(arm);

      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.78, 0.025, 0.1),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      blade.position.set(rx, 0.12, rz);
      drone.add(blade);
      rotors.push(blade);

      const navLed = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 8, 8),
        new THREE.MeshBasicMaterial({ color: idx < 2 ? 0xff2e55 : 0x22c55e })
      );
      navLed.position.set(rx, -0.06, rz);
      drone.add(navLed);
    });

    drone.userData.rotors = rotors;

    this._registerInteractable(drone, {
      type: "drone",
      tag: "空中採訪設備",
      title: "梅高新聞航拍無人機",
      sub: "點擊切換無人機空中俯瞰跟隨視角",
    });

    this.pressDrone = drone;
    this.scene.add(drone);
  }

  /**
   * 建立 4 位可點擊互動的 3D 新聞團隊與檔案館人物角色
   */
  _buildCharacters() {
    // 1. 主播總編輯 林雅筑（站在導播台播報桌後）
    const anchor = this._createHumanoidCharacter({
      jacketColor: 0xc80064,
      pantsColor: 0x1e293b,
      hairColor: 0x1f1712,
      accessory: "tablet",
      badgeTitle: "總編輯主播 林雅筑",
    });
    anchor.root.position.set(0, 0.92, -17.8);
    this._registerInteractable(anchor.root, {
      type: "character",
      charId: "anchor",
      role: "新聞總編輯／主播",
      name: "林雅筑 總編輯",
      tag: "互動人物",
      title: "林雅筑 總編輯主播",
      sub: "點擊聽取梅高新聞館導覽與年度焦點播報",
    });
    this.characters.push({ ...anchor, id: "anchor", mode: "idle" });
    this.scene.add(anchor.root);

    // 2. 校園特派記者 陳冠宇（手持採訪麥克風）
    const reporter = this._createHumanoidCharacter({
      jacketColor: 0x2563eb,
      pantsColor: 0x0f172a,
      hairColor: 0x231f20,
      accessory: "mic",
      badgeTitle: "特派記者 陳冠宇",
    });
    reporter.root.position.set(15.2, 0.36, 9.8);
    reporter.root.rotation.y = -0.65;
    this._registerInteractable(reporter.root, {
      type: "character",
      charId: "reporter",
      role: "校園特派記者",
      name: "陳冠宇 記者",
      tag: "互動人物",
      title: "陳冠宇 校園特派記者",
      sub: "點擊進行現場連線，探索體育奪金與藝文亮點報導",
    });
    this.characters.push({ ...reporter, id: "reporter", mode: "talk" });
    this.scene.add(reporter.root);

    // 3. 新聞攝影師 張哲維（肩扛廣播級攝影機對準記者）
    const cameraman = this._createHumanoidCharacter({
      jacketColor: 0x334155,
      pantsColor: 0x111827,
      hairColor: 0x18181b,
      accessory: "camera",
      badgeTitle: "新聞攝影師 張哲維",
    });
    cameraman.root.position.set(13.1, 0.36, 12.2);
    cameraman.root.lookAt(15.2, 0.36, 9.8);
    this._registerInteractable(cameraman.root, {
      type: "character",
      charId: "cameraman",
      role: "資深新聞攝影師",
      name: "張哲維 攝影師",
      tag: "互動人物",
      title: "張哲維 新聞攝影師",
      sub: "點擊切換最佳取景視角並了解新聞影像紀錄",
    });
    this.characters.push({ ...cameraman, id: "cameraman", mode: "pan" });
    this.scene.add(cameraman.root);

    // 4. 時空檔案館長 梅伯（沿著時空膠囊環道持續巡視走動！）
    const archivist = this._createHumanoidCharacter({
      jacketColor: 0xd97706,
      pantsColor: 0x1e293b,
      hairColor: 0xd1d5db,
      accessory: "tablet",
      badgeTitle: "時空檔案館長 梅伯",
    });
    this._registerInteractable(archivist.root, {
      type: "character",
      charId: "archivist",
      role: "時空膠囊檔案館長",
      name: "梅伯 館長",
      tag: "巡邏互動人物",
      title: "梅伯 時空檔案館長",
      sub: "正在巡視時空膠囊氣動環・點擊與館長對話或同步新檔案",
    });
    this.characters.push({
      ...archivist,
      id: "archivist",
      mode: "patrol",
      patrolAngle: 0.9,
      pauseTimer: 0,
    });
    this.scene.add(archivist.root);
  }

  _createHumanoidCharacter({ jacketColor, pantsColor, hairColor, accessory, badgeTitle }) {
    const root = new THREE.Group();

    // 軀幹
    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.55, 8, 16),
      new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.5 })
    );
    torso.position.y = 1.28;
    torso.castShadow = true;
    root.add(torso);

    // 頭部
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.98;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde2c8, roughness: 0.6 })
    );
    head.castShadow = true;
    headGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.275, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 })
    );
    hair.rotation.x = -0.18;
    headGroup.add(hair);
    root.add(headGroup);

    // 左右手臂樞紐
    const leftArm = this._createLimb(0.1, 0.52, jacketColor);
    leftArm.position.set(-0.42, 1.56, 0);
    root.add(leftArm);

    const rightArm = this._createLimb(0.1, 0.52, jacketColor);
    rightArm.position.set(0.42, 1.56, 0);
    root.add(rightArm);

    // 左右腿樞紐
    const leftLeg = this._createLimb(0.12, 0.62, pantsColor);
    leftLeg.position.set(-0.16, 0.76, 0);
    root.add(leftLeg);

    const rightLeg = this._createLimb(0.12, 0.62, pantsColor);
    rightLeg.position.set(0.16, 0.76, 0);
    root.add(rightLeg);

    // 手持配件
    if (accessory === "mic") {
      rightArm.rotation.x = -0.95;
      const mic = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.03, 0.28, 10),
        new THREE.MeshStandardMaterial({ color: 0x1e293b })
      );
      mic.position.set(0, -0.58, 0.14);
      mic.rotation.x = Math.PI / 3;
      const foam = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xc80064 })
      );
      foam.position.y = 0.15;
      mic.add(foam);
      rightArm.add(mic);
    } else if (accessory === "camera") {
      rightArm.rotation.x = -1.2;
      leftArm.rotation.x = -1.0;
      const camBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.3, 0.68),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 })
      );
      camBox.position.set(0.28, 1.78, 0.28);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.09, 0.24, 14),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.42;
      camBox.add(lens);

      const recLed = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff2e55 })
      );
      recLed.position.set(0.12, 0.18, 0.25);
      camBox.add(recLed);
      root.add(camBox);
    } else if (accessory === "tablet") {
      leftArm.rotation.x = -0.8;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.24, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      pad.position.set(0.08, -0.52, 0.18);
      pad.rotation.x = -0.6;
      leftArm.add(pad);
    }

    // 頭頂職稱名牌 Sprite
    const tagCanvas = document.createElement("canvas");
    tagCanvas.width = 320;
    tagCanvas.height = 72;
    const tctx = tagCanvas.getContext("2d");
    tctx.fillStyle = "rgba(12, 18, 32, 0.85)";
    tctx.strokeStyle = "#fbbf24";
    tctx.lineWidth = 3;
    tctx.beginPath();
    tctx.roundRect(4, 4, 312, 64, 16);
    tctx.fill();
    tctx.stroke();
    tctx.fillStyle = "#ffffff";
    tctx.font = "700 26px 'Noto Sans TC', sans-serif";
    tctx.textAlign = "center";
    tctx.fillText(badgeTitle, 160, 46);

    const tagTex = new THREE.CanvasTexture(tagCanvas);
    tagTex.colorSpace = THREE.SRGBColorSpace;
    const tagSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true }));
    tagSprite.scale.set(2.1, 0.48, 1);
    tagSprite.position.y = 2.62;
    root.add(tagSprite);

    // 擴大人物點擊碰撞盒
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 2.7, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 1.35;
    root.add(hitMesh);

    return { root, headGroup, leftArm, rightArm, leftLeg, rightLeg };
  }

  _createLimb(radius, length, colorHex) {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, length, 6, 10),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 })
    );
    mesh.position.y = -length / 2 - radius * 0.5;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  }

  waveCharacter(charId) {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return;
    if (ch.mode === "patrol") {
      ch.pauseTimer = 5.5;
    }
    // 轉向鏡頭並揮手致意
    const camPosFlat = new THREE.Vector3(
      this.camera.position.x,
      ch.root.position.y,
      this.camera.position.z
    );
    ch.root.lookAt(camPosFlat);

    if (window.gsap) {
      gsap.fromTo(
        ch.rightArm.rotation,
        { x: -2.5, z: -0.2 },
        {
          x: -2.5,
          z: 0.45,
          duration: 0.24,
          yoyo: true,
          repeat: 5,
          onComplete: () => {
            gsap.to(ch.rightArm.rotation, { x: 0, z: 0, duration: 0.3 });
          },
        }
      );
    }

    // 鏡頭溫柔拉近與人物對話
    const dir = new THREE.Vector3()
      .subVectors(this.camera.position, ch.root.position)
      .setY(0)
      .normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    const camPos = ch.root.position.clone().addScaledVector(dir, 5.6);
    camPos.y = ch.root.position.y + 2.5;
    const lookTarget = ch.root.position.clone();
    lookTarget.y += 1.5;

    this.isDroneView = false;
    this._flyCameraTo(camPos, lookTarget, 0.9);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener("pointerdown", (e) => {
      this.pointerDownPos.x = e.clientX;
      this.pointerDownPos.y = e.clientY;
      this.pointerMoved = false;
    });

    dom.addEventListener("pointermove", (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (dx * dx + dy * dy > 36) {
        this.pointerMoved = true;
      }
      if (e.pointerType === "mouse") {
        this._handleHover(e.clientX, e.clientY);
      }
    });

    dom.addEventListener("pointerup", (e) => {
      if (this.pointerMoved) return;
      this._handleClick(e.clientX, e.clientY);
    });

    window.addEventListener("resize", () => this.onResize());
  }

  _pickInteractable(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, true);
    if (!hits.length) return null;

    let obj = hits[0].object;
    while (obj) {
      if (obj.userData && obj.userData.interactMeta) {
        return { object: obj, meta: obj.userData.interactMeta };
      }
      obj = obj.parent;
    }
    return null;
  }

  _handleHover(clientX, clientY) {
    const picked = this._pickInteractable(clientX, clientY);
    if (picked) {
      this.renderer.domElement.style.cursor = "pointer";
      if (this.callbacks.onHover) {
        this.callbacks.onHover(picked.meta, clientX, clientY);
      }
    } else {
      this.renderer.domElement.style.cursor = "grab";
      if (this.callbacks.onHover) {
        this.callbacks.onHover(null, clientX, clientY);
      }
    }
  }

  _handleClick(clientX, clientY) {
    const picked = this._pickInteractable(clientX, clientY);
    if (picked && this.callbacks.onInteract) {
      this.callbacks.onInteract(picked.meta);
    }
  }

  onResize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    const view = this._computeResponsivePanorama(aspect);

    this.defaultCamPos.copy(view.pos);
    this.defaultTarget.copy(view.target);
    this.camera.fov = view.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
  }

  _animate() {
    requestAnimationFrame(this._animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 1. 中央校徽紀念碑緩慢旋轉與懸浮
    if (this.centerEmblemGroup) {
      this.centerEmblemGroup.rotation.y = elapsed * 0.45;
      this.centerEmblemGroup.position.y = 3.15 + Math.sin(elapsed * 1.8) * 0.12;
    }

    // 2. 屋頂衛星碟盤與電波塔動畫
    if (this.roofDish) {
      this.roofDish.rotation.y = Math.sin(elapsed * 0.5) * 0.85;
    }
    if (this.towerBeaconMat) {
      const bright = Math.sin(elapsed * 5.5) > 0;
      this.towerBeaconMat.color.setHex(bright ? 0xff2e55 : 0x550a1b);
    }
    this.radioRings.forEach((ring) => {
      const p = (elapsed * 0.55 + ring.userData.phase) % 1;
      const sc = 1 + p * 7.5;
      ring.scale.set(sc, sc, 1);
      ring.material.opacity = (1 - p) * 0.65;
    });

    // 3. 氣動傳輸管道中的新聞能量球流動
    this.pulseOrbs.forEach((orb) => {
      const t = (elapsed * 0.28 + orb.userData.offset) % 1;
      orb.userData.curve.getPointAt(t, orb.position);
    });

    // 4. 時空膠囊內部微縮報紙卷軸旋轉
    this.capsuleMap.forEach((cap) => {
      const speed = cap.year === this.openedYear ? 2.4 : 0.45;
      cap.innerCore.rotation.y += dt * speed;
      if (cap.year === this.openedYear) {
        cap.innerCore.position.y = 1.65 + Math.sin(elapsed * 3.2) * 0.08;
      } else {
        cap.innerCore.position.y = 1.35;
      }
    });

    // 5. 報紙輪轉印刷機滾筒運轉
    if (this.pressBoostTimer > 0) {
      this.pressBoostTimer = Math.max(0, this.pressBoostTimer - dt);
    }
    const pressSpeedMult = this.pressBoostTimer > 0 ? 3.2 : 1.0;
    this.pressRollers.forEach((roller) => {
      roller.rotation.z += dt * 2.8 * roller.userData.dir * pressSpeedMult;
    });

    // 6. SNG 衛星新聞採訪車沿環場車道平穩行駛
    if (this.sngVan) {
      if (this.vanPausedTimer > 0) {
        this.vanPausedTimer = Math.max(0, this.vanPausedTimer - dt);
      } else {
        this.vanAngle += dt * 0.16;
      }
      const roadR = 23.1;
      const vx = Math.cos(this.vanAngle) * roadR;
      const vz = Math.sin(this.vanAngle) * roadR;
      this.sngVan.position.set(vx, 0.02, vz);
      // 車頭朝向切線行進方向
      const nextAngle = this.vanAngle + 0.02;
      this.sngVan.lookAt(Math.cos(nextAngle) * roadR, 0.02, Math.sin(nextAngle) * roadR);

      if (this.vanPausedTimer <= 0) {
        this.sngVan.userData.wheels.forEach((w) => {
          w.rotation.x += dt * 5.2;
        });
      }
      this.sngVan.userData.dish.rotation.y = elapsed * 1.4;
    }

    // 7. 新聞航拍無人機環空飛行與四軸螺旋槳高速旋轉
    if (this.pressDrone) {
      this.droneAngle = elapsed * 0.26;
      const dx = Math.cos(this.droneAngle) * 16.5;
      const dz = Math.sin(this.droneAngle * 1.5) * 12.5 - 2.0;
      const dy = 11.8 + Math.sin(elapsed * 1.5) * 0.65;
      this.pressDrone.position.set(dx, dy, dz);

      const lookAhead = this.droneAngle + 0.05;
      this.pressDrone.lookAt(
        Math.cos(lookAhead) * 16.5,
        dy - 0.1,
        Math.sin(lookAhead * 1.5) * 12.5 - 2.0
      );
      this.pressDrone.userData.rotors.forEach((b) => {
        b.rotation.y += dt * 32;
      });

      // 若處於無人機空拍視角模式，鏡頭跟隨無人機俯瞰全場
      if (this.isDroneView) {
        this.camera.position.set(dx, dy - 0.45, dz);
        this.controls.target.set(0, 2.2, -3.5);
      }
    }

    // 8. 互動人物自然呼吸、擺手與館長巡邏行走動畫
    this.characters.forEach((ch, idx) => {
      if (ch.mode === "patrol") {
        if (ch.pauseTimer > 0) {
          ch.pauseTimer = Math.max(0, ch.pauseTimer - dt);
          ch.leftLeg.rotation.x = 0;
          ch.rightLeg.rotation.x = 0;
        } else {
          ch.patrolAngle += dt * 0.11;
          const walkR = 12.15;
          const px = Math.cos(ch.patrolAngle) * walkR;
          const pz = Math.sin(ch.patrolAngle) * walkR;
          ch.root.position.set(px, 0.36, pz);
          ch.root.lookAt(
            Math.cos(ch.patrolAngle + 0.04) * walkR,
            0.36,
            Math.sin(ch.patrolAngle + 0.04) * walkR
          );
          const swing = Math.sin(elapsed * 5.2) * 0.45;
          ch.leftLeg.rotation.x = swing;
          ch.rightLeg.rotation.x = -swing;
          ch.rightArm.rotation.x = swing * 0.7;
        }
      } else if (ch.mode === "pan") {
        ch.root.rotation.y += Math.sin(elapsed * 0.9) * 0.0025;
      } else {
        ch.headGroup.rotation.y = Math.sin(elapsed * 1.1 + idx) * 0.18;
      }
    });

    // 9. 更新所有 3D 儀表板與跑馬燈顯示器
    this.displays.update(elapsed, {
      vanAngle: this.vanAngle,
      droneAngle: this.droneAngle,
      pressSpeed: pressSpeedMult,
    });

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
