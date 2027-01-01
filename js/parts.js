/**
 * Mature Dark Industrial Tech & Brushed Titanium Component Catalog for
 * DIY Ball-Rolling Mechanism.
 * Calibrated for realistic Earth-scale gravity (g = 9.81 m/s^2).
 */
(function (global) {
  'use strict';

  // Refined anodized industrial accent colors
  const PALETTE = {
    blue: '#5f96bf',
    blueBright: '#84b4d6',
    blueDark: '#2f5675',
    crimson: '#b54c5a',
    crimsonBright: '#cf7480',
    crimsonDark: '#6b222d',
    emerald: '#4da37e',
    emeraldBright: '#7bc4a3',
    brass: '#c49654',
    brassBright: '#dfb87d',
  };

  const BALL_MATERIALS = {
    steel: {
      label: 'Steel',
      density: 0.011,
      restitution: 0.38,
      friction: 0.012,
      frictionAir: 0.0004,
    },
    alloy: {
      label: 'Alloy',
      density: 0.0055,
      restitution: 0.48,
      friction: 0.018,
      frictionAir: 0.0006,
    },
    rubber: {
      label: 'Bouncy',
      density: 0.0038,
      restitution: 0.88,
      friction: 0.04,
      frictionAir: 0.0007,
    },
  };

  const PART_CATEGORIES = [
    { id: 'objects', label: 'Objects' },
    { id: 'structures', label: 'Structures' },
    { id: 'powered', label: 'Powered & Launch' },
    { id: 'controls', label: 'Switches & Flag' },
  ];

  const PART_CATALOG = [
    // === Objects ===
    {
      type: 'ball',
      category: 'objects',
      name: 'Rolling Ball',
      defaults: () => ({ radius: 18, material: 'steel', angle: 0 }),
      resizable: false,
      rotatable: false,
    },
    {
      type: 'crate',
      category: 'objects',
      name: 'Alloy Crate',
      defaults: () => ({ width: 42, height: 42, angle: 0 }),
      resizable: false,
      rotatable: true,
    },
    {
      type: 'domino',
      category: 'objects',
      name: 'Domino',
      defaults: () => ({ width: 12, height: 56, angle: 0 }),
      resizable: false,
      rotatable: true,
    },

    // === Structures ===
    {
      type: 'ramp',
      category: 'structures',
      name: 'Metal Rail',
      defaults: () => ({ width: 220, height: 16, angle: 0.18 }),
      resizable: 'width',
      minWidth: 60,
      maxWidth: 520,
      rotatable: true,
    },
    {
      type: 'seesaw',
      category: 'structures',
      name: 'Seesaw',
      defaults: () => ({ width: 180, height: 14, angle: 0 }),
      resizable: 'width',
      minWidth: 100,
      maxWidth: 340,
      rotatable: false,
    },
    {
      type: 'spinner',
      category: 'structures',
      name: 'Cross Rotor',
      defaults: () => ({ size: 96, angle: 0 }),
      resizable: false,
      rotatable: false,
    },

    // === Powered & Launch ===
    {
      type: 'conveyor',
      category: 'powered',
      name: 'Conveyor',
      defaults: () => ({ width: 200, height: 26, angle: 0, dir: 1, speed: 11.5, startOn: false }),
      resizable: 'width',
      minWidth: 90,
      maxWidth: 420,
      rotatable: true,
    },
    {
      type: 'spring',
      category: 'powered',
      name: 'Spring Pad',
      defaults: () => ({ width: 76, height: 34, angle: 0, power: 26 }),
      resizable: false,
      rotatable: true,
    },
    {
      type: 'gravity',
      category: 'powered',
      name: 'Ion Thruster',
      defaults: () => ({ width: 86, height: 190, angle: 0, power: 1.35, startOn: false }),
      resizable: 'height',
      minHeight: 80,
      maxHeight: 440,
      rotatable: true,
    },
    {
      type: 'magnet',
      category: 'powered',
      name: 'Electromagnet',
      defaults: () => ({ radius: 22, range: 170, polarity: 1, strength: 1.3, startOn: false, angle: 0 }),
      resizable: false,
      rotatable: false,
    },

    // === Controls & Goal ===
    {
      type: 'btn_once',
      category: 'controls',
      name: 'One-Shot Btn',
      defaults: () => ({ width: 64, height: 22, angle: 0, action: 'power' }),
      resizable: false,
      rotatable: true,
    },
    {
      type: 'btn_toggle',
      category: 'controls',
      name: 'Toggle Switch',
      defaults: () => ({ width: 64, height: 22, angle: 0, action: 'power' }),
      resizable: false,
      rotatable: true,
    },
    {
      type: 'flag',
      category: 'controls',
      name: 'Goal Flag',
      defaults: () => ({ width: 48, height: 82, angle: 0 }),
      resizable: false,
      rotatable: false,
    },
  ];

  const CATALOG_MAP = {};
  PART_CATALOG.forEach((p) => {
    CATALOG_MAP[p.type] = p;
  });

  function getCatalogItem(type) {
    return CATALOG_MAP[type];
  }

  function isWireSource(type) {
    return type === 'btn_once' || type === 'btn_toggle';
  }

  function isWireTarget(type) {
    return type === 'conveyor' || type === 'gravity' || type === 'magnet';
  }

  function isRopeAttachable(type) {
    return type === 'ball' || type === 'crate' || type === 'domino' || type === 'seesaw';
  }

  function getWirePortPos(item) {
    const a = item.angle || 0;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    if (isWireSource(item.type)) {
      return { x: item.x - sin * 10, y: item.y + cos * 10 };
    }
    if (item.type === 'conveyor') {
      return { x: item.x, y: item.y };
    }
    if (item.type === 'gravity') {
      const hh = (item.height || 190) / 2 - 6;
      return { x: item.x - sin * hh, y: item.y + cos * hh };
    }
    if (item.type === 'magnet') {
      return { x: item.x, y: item.y };
    }
    return { x: item.x, y: item.y };
  }

  /** Axis-aligned world bounding box for marquee selection & group framing */
  function getItemBounds(item) {
    if (item.type === 'ball') {
      const r = item.radius || 18;
      return { minX: item.x - r, minY: item.y - r, maxX: item.x + r, maxY: item.y + r };
    }
    if (item.type === 'magnet') {
      const r = item.radius || 22;
      return { minX: item.x - r, minY: item.y - r, maxX: item.x + r, maxY: item.y + r };
    }
    if (item.type === 'spinner') {
      const hs = (item.size || 96) / 2;
      return { minX: item.x - hs, minY: item.y - hs, maxX: item.x + hs, maxY: item.y + hs };
    }
    if (item.type === 'flag') {
      const hh = (item.height || 82) / 2;
      return { minX: item.x - 20, minY: item.y - hh, maxX: item.x + 42, maxY: item.y + hh };
    }
    const hw = (item.width || 60) / 2;
    const hh = (item.height || 24) / 2;
    const ang = item.angle || 0;
    const c = Math.abs(Math.cos(ang));
    const s = Math.abs(Math.sin(ang));
    const rx = hw * c + hh * s;
    const ry = hw * s + hh * c;
    const extraDown = item.type === 'seesaw' ? 30 : 0;
    return {
      minX: item.x - rx,
      minY: item.y - ry,
      maxX: item.x + rx,
      maxY: item.y + Math.max(ry, extraDown),
    };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /** Draw brushed hex bolt with restrained metallic rim */
  function drawMetalBolt(ctx, x, y, r = 4, accentColor = PALETTE.blue) {
    const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    grad.addColorStop(0, '#dde7f2');
    grad.addColorStop(0.55, '#76879c');
    grad.addColorStop(1, '#232d3c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  /** Draw machined brushed-titanium beam with restrained anodized trim */
  function drawMetalBeam(ctx, w, h, accentColor = PALETTE.blue) {
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, '#49586d');
    grad.addColorStop(0.24, '#323f52');
    grad.addColorStop(0.6, '#232e3e');
    grad.addColorStop(1, '#141b26');

    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fillStyle = grad;
    ctx.fill();

    // Brushed metallic sheen + subtle center groove
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(210, 226, 244, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2 + 2.5);
    ctx.lineTo(w / 2, -h / 2 + 2.5);
    ctx.stroke();

    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 12, 0);
    ctx.lineTo(w / 2 - 12, 0);
    ctx.stroke();
    ctx.restore();

    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.strokeStyle = 'rgba(148, 178, 208, 0.36)';
    ctx.lineWidth = 1.15;
    ctx.stroke();
  }

  /**
   * Build Matter.js physics bodies & constraints for a component.
   */
  function createPhysicsForPart(item) {
    const { Bodies, Body, Constraint } = Matter;
    const x = item.x;
    const y = item.y;
    const angle = item.angle || 0;

    switch (item.type) {
      case 'ball': {
        const mat = BALL_MATERIALS[item.material || 'steel'] || BALL_MATERIALS.steel;
        const body = Bodies.circle(x, y, item.radius || 18, {
          density: mat.density,
          restitution: mat.restitution,
          friction: mat.friction,
          frictionAir: mat.frictionAir,
          slop: 0.015,
          label: 'ball',
        });
        body.plugin = { itemId: item.id, partType: 'ball', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'crate': {
        const w = item.width || 42;
        const h = item.height || 42;
        const body = Bodies.rectangle(x, y, w, h, {
          angle,
          density: 0.0055,
          friction: 0.35,
          frictionStatic: 0.55,
          restitution: 0.16,
          frictionAir: 0.0008,
          chamfer: { radius: 3 },
          label: 'crate',
        });
        body.plugin = { itemId: item.id, partType: 'crate', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'domino': {
        const body = Bodies.rectangle(x, y, item.width, item.height, {
          angle,
          density: 0.0035,
          friction: 0.15,
          frictionStatic: 0.42,
          restitution: 0.22,
          frictionAir: 0.0006,
          chamfer: { radius: 2 },
          slop: 0.012,
          label: 'domino',
        });
        body.plugin = { itemId: item.id, partType: 'domino', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'ramp': {
        const body = Bodies.rectangle(x, y, item.width, item.height, {
          isStatic: true,
          angle,
          friction: 0.008,
          restitution: 0.25,
          chamfer: { radius: 4 },
          label: 'ramp',
        });
        body.plugin = { itemId: item.id, partType: 'ramp', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'seesaw': {
        const plank = Bodies.rectangle(x, y, item.width, item.height, {
          angle,
          density: 0.0028,
          friction: 0.08,
          restitution: 0.22,
          frictionAir: 0.004,
          chamfer: { radius: 3 },
          label: 'seesaw',
        });
        plank.plugin = { itemId: item.id, partType: 'seesaw', item };
        const pin = Constraint.create({
          pointA: { x, y },
          bodyB: plank,
          pointB: { x: 0, y: 0 },
          stiffness: 1,
          length: 0,
        });
        return { bodies: [plank], constraints: [pin], mainBody: plank };
      }

      case 'spinner': {
        const size = item.size || 96;
        const thick = 14;
        const barH = Bodies.rectangle(x, y, size, thick, { chamfer: { radius: 4 } });
        const barV = Bodies.rectangle(x, y, thick, size, { chamfer: { radius: 4 } });
        const cross = Body.create({
          parts: [barH, barV],
          density: 0.0025,
          friction: 0.04,
          restitution: 0.26,
          frictionAir: 0.006,
          label: 'spinner',
        });
        Body.setAngle(cross, angle);
        cross.plugin = { itemId: item.id, partType: 'spinner', item };
        const pin = Constraint.create({
          pointA: { x, y },
          bodyB: cross,
          pointB: { x: 0, y: 0 },
          stiffness: 1,
          length: 0,
        });
        return { bodies: [cross], constraints: [pin], mainBody: cross };
      }

      case 'spring': {
        const body = Bodies.rectangle(x, y, item.width, item.height, {
          isStatic: true,
          angle,
          friction: 0.12,
          restitution: 0.1,
          chamfer: { radius: 4 },
          label: 'spring',
        });
        body.plugin = { itemId: item.id, partType: 'spring', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'conveyor': {
        const body = Bodies.rectangle(x, y, item.width, item.height, {
          isStatic: true,
          angle,
          friction: 0.04,
          restitution: 0.05,
          chamfer: { radius: item.height / 2 - 1 },
          label: 'conveyor',
        });
        body.plugin = { itemId: item.id, partType: 'conveyor', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'gravity': {
        const body = Bodies.rectangle(x, y, item.width, item.height, {
          isStatic: true,
          isSensor: true,
          angle,
          label: 'gravity',
        });
        body.plugin = { itemId: item.id, partType: 'gravity', item };
        return { bodies: [body], constraints: [], mainBody: body };
      }

      case 'magnet': {
        const core = Bodies.circle(x, y, item.radius || 22, {
          isStatic: true,
          friction: 0.2,
          restitution: 0.25,
          label: 'magnet',
        });
        core.plugin = { itemId: item.id, partType: 'magnet', item };
        return { bodies: [core], constraints: [], mainBody: core };
      }

      case 'btn_once':
      case 'btn_toggle': {
        const w = item.width || 64;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const base = Bodies.rectangle(x - sin * 4, y + cos * 4, w, 12, {
          isStatic: true,
          angle,
          friction: 0.1,
          restitution: 0.15,
          chamfer: { radius: 3 },
          label: 'button-base',
        });
        base.plugin = { itemId: item.id, partType: 'button-base', item };
        const sensor = Bodies.rectangle(x + sin * 6, y - cos * 6, w - 10, 18, {
          isStatic: true,
          isSensor: true,
          angle,
          label: 'button-sensor',
        });
        sensor.plugin = { itemId: item.id, partType: 'button-sensor', item };
        return { bodies: [base, sensor], constraints: [], mainBody: base };
      }

      case 'flag': {
        const h = item.height || 82;
        const sensor = Bodies.rectangle(x, y - 4, 34, h - 10, {
          isStatic: true,
          isSensor: true,
          label: 'flag-sensor',
        });
        sensor.plugin = { itemId: item.id, partType: 'flag-sensor', item };
        return { bodies: [sensor], constraints: [], mainBody: sensor };
      }

      default:
        return { bodies: [], constraints: [], mainBody: null };
    }
  }

  /**
   * Draw a component in Mature Dark Industrial Tech & Brushed Titanium style.
   */
  function drawPart(ctx, item, pose, runtimeState, timeSec, isGhost = false) {
    const x = pose.x;
    const y = pose.y;
    const angle = pose.angle || 0;
    const state = runtimeState || {};

    ctx.save();
    if (isGhost) ctx.globalAlpha = 0.58;

    switch (item.type) {
      case 'ball': {
        const r = item.radius || 18;
        const mat = item.material || 'steel';
        ctx.translate(x, y);

        // Subtle machined rim shadow
        ctx.fillStyle = mat === 'rubber' ? 'rgba(181, 76, 90, 0.14)' : 'rgba(95, 150, 191, 0.12)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.rotate(angle);

        if (mat === 'steel') {
          const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.08, 0, 0, r);
          g.addColorStop(0, '#eef4fa');
          g.addColorStop(0.26, '#b7c6d6');
          g.addColorStop(0.68, '#4d5f74');
          g.addColorStop(1, '#19212c');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();

          // Machined bearing groove + spin dot
          ctx.strokeStyle = 'rgba(124, 176, 214, 0.65)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.56, 0.2, Math.PI * 1.25);
          ctx.stroke();
          ctx.fillStyle = PALETTE.blueBright;
          ctx.beginPath();
          ctx.arc(r * 0.54, 0, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (mat === 'alloy') {
          const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
          g.addColorStop(0, '#d8e6f2');
          g.addColorStop(0.42, '#6d87a4');
          g.addColorStop(1, '#1d2a3c');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(150, 194, 224, 0.65)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-r * 0.64, 0);
          ctx.lineTo(r * 0.64, 0);
          ctx.stroke();
        } else {
          // Deep anodized crimson rubber ball
          const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
          g.addColorStop(0, '#dba0a8');
          g.addColorStop(0.45, '#a84351');
          g.addColorStop(1, '#4c1821');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d99aa3';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-r * 0.7, 0);
          ctx.lineTo(r * 0.7, 0);
          ctx.stroke();
        }
        ctx.restore();

        ctx.strokeStyle = mat === 'rubber' ? 'rgba(207, 116, 128, 0.65)' : 'rgba(148, 186, 218, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.23, r * 0.12, -0.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'crate': {
        const w = item.width || 42;
        const h = item.height || 42;
        ctx.translate(x, y);
        ctx.rotate(angle);

        const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        g.addColorStop(0, '#415064');
        g.addColorStop(0.5, '#263242');
        g.addColorStop(1, '#141b25');
        roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(124, 176, 214, 0.42)';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        const pad = 6;
        ctx.fillStyle = '#111823';
        ctx.fillRect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2);
        ctx.strokeStyle = '#4c6078';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + pad + 2, -h / 2 + pad + 2);
        ctx.lineTo(w / 2 - pad - 2, h / 2 - pad - 2);
        ctx.moveTo(w / 2 - pad - 2, -h / 2 + pad + 2);
        ctx.lineTo(-w / 2 + pad + 2, h / 2 - pad - 2);
        ctx.stroke();

        ctx.fillStyle = PALETTE.crimson;
        const c = w / 2 - 4.5;
        [[-c, -c], [c, -c], [-c, c], [c, c]].forEach(([cx, cy]) => {
          ctx.beginPath();
          ctx.arc(cx, cy, 1.9, 0, Math.PI * 2);
          ctx.fill();
        });
        break;
      }

      case 'domino': {
        const w = item.width;
        const h = item.height;
        ctx.translate(x, y);
        ctx.rotate(angle);

        const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
        grad.addColorStop(0, '#55667d');
        grad.addColorStop(0.5, '#2b3749');
        grad.addColorStop(1, '#161e2b');
        roundRectPath(ctx, -w / 2, -h / 2, w, h, 2.5);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(124, 176, 214, 0.6)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(124, 176, 214, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 2, 0);
        ctx.lineTo(w / 2 - 2, 0);
        ctx.stroke();

        ctx.fillStyle = PALETTE.crimsonBright;
        ctx.beginPath();
        ctx.arc(0, -h * 0.26, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.blueBright;
        ctx.beginPath();
        ctx.arc(0, h * 0.18, 2, 0, Math.PI * 2);
        ctx.arc(0, h * 0.34, 2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'ramp': {
        ctx.translate(x, y);
        ctx.rotate(angle);
        drawMetalBeam(ctx, item.width, item.height, PALETTE.blue);
        const inset = Math.min(13, item.width / 4);
        drawMetalBolt(ctx, -item.width / 2 + inset, 0, 3.5, PALETTE.blue);
        drawMetalBolt(ctx, item.width / 2 - inset, 0, 3.5, PALETTE.blue);
        break;
      }

      case 'seesaw': {
        ctx.save();
        ctx.translate(item.x, item.y);
        const standH = 30;
        const standW = 36;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-standW / 2, standH);
        ctx.lineTo(standW / 2, standH);
        ctx.closePath();
        const sg = ctx.createLinearGradient(0, 0, 0, standH);
        sg.addColorStop(0, '#3a495e');
        sg.addColorStop(1, '#141c28');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(124, 176, 214, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        roundRectPath(ctx, -standW / 2 - 6, standH - 4, standW + 12, 7, 3);
        ctx.fillStyle = '#1b2434';
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.translate(x, y);
        ctx.rotate(angle);
        drawMetalBeam(ctx, item.width, item.height, PALETTE.crimson);
        drawMetalBolt(ctx, 0, 0, 6, PALETTE.blue);
        break;
      }

      case 'spinner': {
        const size = item.size || 96;
        const thick = 14;
        ctx.translate(x, y);
        ctx.rotate(angle);
        drawMetalBeam(ctx, size, thick, PALETTE.blue);
        ctx.rotate(Math.PI / 2);
        drawMetalBeam(ctx, size, thick, PALETTE.crimson);
        drawMetalBolt(ctx, 0, 0, 7, PALETTE.blue);
        break;
      }

      case 'spring': {
        const w = item.width;
        const h = item.height;
        const comp = state.springAnim ? Math.sin(state.springAnim * Math.PI) * 10 : 0;

        ctx.translate(x, y);
        ctx.rotate(angle);

        const baseY = h / 2 - 7;
        const topY = -h / 2 + 5 + comp;

        // Tempered crimson-steel coils
        ctx.strokeStyle = PALETTE.crimsonBright;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        [-w * 0.24, w * 0.24].forEach((cx) => {
          ctx.beginPath();
          const coils = 4;
          for (let i = 0; i <= coils; i++) {
            const t = i / coils;
            const cy = baseY - (baseY - topY) * t;
            const ox = i === 0 || i === coils ? 0 : i % 2 === 1 ? -7 : 7;
            if (i === 0) ctx.moveTo(cx + ox, cy);
            else ctx.lineTo(cx + ox, cy);
          }
          ctx.stroke();
        });

        // Dark titanium base
        roundRectPath(ctx, -w / 2, h / 2 - 9, w, 9, 3);
        ctx.fillStyle = '#253142';
        ctx.fill();
        ctx.strokeStyle = 'rgba(124, 176, 214, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Anodized crimson launch plate
        roundRectPath(ctx, -w / 2 + 2, topY - 6, w - 4, 11, 5);
        const tg = ctx.createLinearGradient(0, topY - 6, 0, topY + 5);
        tg.addColorStop(0, '#c25765');
        tg.addColorStop(1, '#7c2b37');
        ctx.fillStyle = tg;
        ctx.fill();
        ctx.strokeStyle = '#d98f99';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.strokeStyle = '#f2e8ea';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-6, topY + 1);
        ctx.lineTo(0, topY - 3);
        ctx.lineTo(6, topY + 1);
        ctx.stroke();
        break;
      }

      case 'conveyor': {
        const w = item.width;
        const h = item.height;
        const r = h / 2;
        const powered = state.powered !== undefined ? state.powered : true;
        const dir = state.effectiveDir != null ? state.effectiveDir : (item.dir || 1);
        const speed = item.speed || 9.5;
        const phase = state.running && powered ? timeSec * speed * 12 * dir : 0;
        const accent = powered ? (dir > 0 ? PALETTE.blueBright : PALETTE.crimsonBright) : '#49586b';

        ctx.translate(x, y);
        ctx.rotate(angle);

        roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
        const beltGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        beltGrad.addColorStop(0, '#2a3546');
        beltGrad.addColorStop(0.5, '#161e2b');
        beltGrad.addColorStop(1, '#0e141e');
        ctx.fillStyle = beltGrad;
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = powered ? 1.5 : 1.05;
        ctx.stroke();

        roundRectPath(ctx, -w / 2 + r, -h / 2 + 4, w - r * 2, h - 8, 4);
        ctx.fillStyle = '#0d131c';
        ctx.fill();

        ctx.save();
        roundRectPath(ctx, -w / 2 + r, -h / 2 + 2, w - r * 2, h - 4, 3);
        ctx.clip();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = powered ? 0.85 : 0.3;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const spacing = 22;
        const offset = ((phase % spacing) + spacing) % spacing;
        for (let cx = -w / 2 - spacing + offset; cx < w / 2 + spacing; cx += spacing) {
          ctx.beginPath();
          ctx.moveTo(cx - 4 * dir, -4);
          ctx.lineTo(cx + 3 * dir, 0);
          ctx.lineTo(cx - 4 * dir, 4);
          ctx.stroke();
        }
        ctx.restore();

        const wheelAngle = state.running && powered ? timeSec * speed * 0.95 * dir : 0;
        [-w / 2 + r, w / 2 - r].forEach((rx) => {
          ctx.save();
          ctx.translate(rx, 0);
          ctx.rotate(wheelAngle);
          const rg = ctx.createRadialGradient(-2, -2, 1, 0, 0, r - 3);
          rg.addColorStop(0, '#cfdce9');
          rg.addColorStop(0.65, '#596b82');
          rg.addColorStop(1, '#1d2634');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(0, 0, r - 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.1;
          ctx.stroke();

          ctx.strokeStyle = '#0b1018';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-(r - 5), 0);
          ctx.lineTo(r - 5, 0);
          ctx.moveTo(0, -(r - 5));
          ctx.lineTo(0, r - 5);
          ctx.stroke();
          ctx.restore();
        });

        ctx.fillStyle = powered ? accent : '#2e3a4c';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'gravity': {
        const w = item.width;
        const h = item.height;
        const powered = state.powered !== undefined ? state.powered : true;
        ctx.translate(x, y);
        ctx.rotate(angle);

        const fieldGrad = ctx.createLinearGradient(0, h / 2, 0, -h / 2);
        if (powered) {
          fieldGrad.addColorStop(0, 'rgba(95, 150, 191, 0.24)');
          fieldGrad.addColorStop(0.55, 'rgba(72, 122, 162, 0.11)');
          fieldGrad.addColorStop(1, 'rgba(95, 150, 191, 0.015)');
        } else {
          fieldGrad.addColorStop(0, 'rgba(95, 112, 134, 0.12)');
          fieldGrad.addColorStop(1, 'rgba(95, 112, 134, 0.02)');
        }
        roundRectPath(ctx, -w / 2, -h / 2, w, h, 8);
        ctx.fillStyle = fieldGrad;
        ctx.fill();

        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = powered ? 'rgba(124, 176, 214, 0.42)' : 'rgba(110, 130, 154, 0.25)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();

        if (powered) {
          ctx.save();
          roundRectPath(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 14, 6);
          ctx.clip();
          const spacing = 34;
          const flow = (timeSec * 72 * (item.power || 1)) % spacing;
          ctx.strokeStyle = 'rgba(132, 180, 214, 0.6)';
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let cy = h / 2 - flow; cy > -h / 2 - spacing; cy -= spacing) {
            const alpha = Math.max(0.1, Math.min(0.75, 1 - Math.abs(cy) / (h * 0.58)));
            ctx.globalAlpha = isGhost ? alpha * 0.6 : alpha;
            ctx.beginPath();
            ctx.moveTo(-13, cy + 6);
            ctx.lineTo(0, cy - 5);
            ctx.lineTo(13, cy + 6);
            ctx.stroke();
          }
          ctx.restore();
        }

        roundRectPath(ctx, -w / 2 - 2, h / 2 - 12, w + 4, 12, 4);
        ctx.fillStyle = '#253142';
        ctx.fill();
        ctx.strokeStyle = powered ? PALETTE.blueBright : '#506175';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = powered ? PALETTE.blueBright : '#3a485c';
        ctx.beginPath();
        ctx.arc(0, h / 2 - 6, 3.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'magnet': {
        const r = item.radius || 22;
        const range = item.range || 170;
        const powered = state.powered !== undefined ? state.powered : true;
        const attract = (item.polarity || 1) > 0;
        const colorRGB = attract ? '95, 150, 191' : '181, 76, 90';

        ctx.translate(x, y);

        if (powered) {
          for (let i = 0; i < 3; i++) {
            const phase = ((timeSec * 0.6 * (attract ? -1 : 1) + i / 3) % 1 + 1) % 1;
            const rad = r + phase * (range - r);
            const alpha = (1 - Math.abs(phase - 0.5) * 1.8) * 0.3;
            ctx.strokeStyle = `rgba(${colorRGB}, ${Math.max(0.04, alpha)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, rad, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = powered ? `rgba(${colorRGB}, 0.34)` : 'rgba(110, 128, 152, 0.2)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(0, 0, range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        const cg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
        if (powered) {
          cg.addColorStop(0, attract ? '#9dc3de' : '#d68d97');
          cg.addColorStop(0.5, attract ? '#3a668a' : '#85323e');
          cg.addColorStop(1, '#121a26');
        } else {
          cg.addColorStop(0, '#5a6a7e');
          cg.addColorStop(1, '#161e2b');
        }
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = powered ? (attract ? PALETTE.blueBright : PALETTE.crimsonBright) : '#49586b';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = powered ? '#eef4fa' : '#7f90a5';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(attract ? 'N' : 'S', 0, 1);
        break;
      }

      case 'btn_once':
      case 'btn_toggle': {
        const w = item.width || 64;
        const isToggle = item.type === 'btn_toggle';
        const active = !!state.buttonActive;
        const pressOffset = active ? 5 : 0;

        ctx.translate(x, y);
        ctx.rotate(angle);

        const capW = w - 16;
        const capH = 10;
        const capY = -11 + pressOffset;
        const capColor = active
          ? PALETTE.emerald
          : isToggle
          ? PALETTE.blue
          : PALETTE.crimson;

        ctx.save();
        ctx.shadowColor = capColor;
        ctx.shadowBlur = active ? 9 : 4;
        roundRectPath(ctx, -capW / 2, capY, capW, capH, 4);
        ctx.fillStyle = capColor;
        ctx.fill();
        ctx.restore();

        roundRectPath(ctx, -w / 2, -2, w, 14, 4);
        const bg = ctx.createLinearGradient(0, -2, 0, 12);
        bg.addColorStop(0, '#415064');
        bg.addColorStop(1, '#171f2c');
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = active ? PALETTE.emeraldBright : '#6f87a3';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#d7e4f2';
        ctx.font = 'bold 8.5px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isToggle ? 'TOGGLE' : '1-SHOT', 0, 5);

        ctx.fillStyle = active ? PALETTE.emeraldBright : PALETTE.blueBright;
        ctx.beginPath();
        ctx.arc(0, 11, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0a1019';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        break;
      }

      case 'flag': {
        const h = item.height || 82;
        const cleared = !!state.flagCleared;
        const flagColor = cleared ? PALETTE.emerald : PALETTE.crimson;
        const flagEdge = cleared ? PALETTE.emeraldBright : PALETTE.crimsonBright;
        const wave = Math.sin(timeSec * (cleared ? 7 : 3.8)) * 3;

        ctx.translate(x, y);

        const beamGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        beamGrad.addColorStop(0, cleared ? 'rgba(77, 163, 126, 0.03)' : 'rgba(181, 76, 90, 0.03)');
        beamGrad.addColorStop(0.5, cleared ? 'rgba(77, 163, 126, 0.13)' : 'rgba(181, 76, 90, 0.13)');
        beamGrad.addColorStop(1, cleared ? 'rgba(77, 163, 126, 0.2)' : 'rgba(181, 76, 90, 0.2)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(-16, -h / 2 + 8, 32, h - 16);

        roundRectPath(ctx, -20, h / 2 - 9, 40, 9, 3);
        ctx.fillStyle = '#263344';
        ctx.fill();
        ctx.strokeStyle = flagColor;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.strokeStyle = '#b9cadb';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, h / 2 - 9);
        ctx.lineTo(0, -h / 2 + 6);
        ctx.stroke();

        ctx.save();
        ctx.shadowColor = flagColor;
        ctx.shadowBlur = cleared ? 10 : 5;
        ctx.fillStyle = flagColor;
        ctx.beginPath();
        ctx.arc(0, -h / 2 + 5, 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(2, -h / 2 + 10);
        ctx.quadraticCurveTo(22, -h / 2 + 13 + wave, 42, -h / 2 + 21 - wave * 0.5);
        ctx.quadraticCurveTo(22, -h / 2 + 29 + wave, 2, -h / 2 + 34);
        ctx.closePath();
        ctx.fillStyle = flagColor;
        ctx.fill();
        ctx.strokeStyle = flagEdge;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();

        if (cleared) {
          ctx.fillStyle = '#0c271b';
          ctx.font = 'bold 11px sans-serif';
          ctx.fillText('✓', 10, -h / 2 + 25);
        }
        break;
      }
    }

    ctx.restore();
  }

  /** Refined brushed-titanium SVG icons for component dock */
  function getPartIconSVG(type) {
    switch (type) {
      case 'ball':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <defs><radialGradient id="sb" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#edf3fa"/><stop offset="42%" stop-color="#8ea3ba"/><stop offset="100%" stop-color="#1d2634"/></radialGradient></defs>
          <circle cx="28" cy="20" r="12.5" fill="url(#sb)" stroke="#7cb0d6" stroke-width="1.3"/>
          <circle cx="33" cy="20" r="2.1" fill="#7cb0d6"/>
        </svg>`;
      case 'crate':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="15" y="6" width="26" height="26" rx="3" fill="#253142" stroke="#6d9ec4" stroke-width="1.2"/>
          <line x1="19" y1="10" x2="37" y2="28" stroke="#5b7089" stroke-width="2.4"/>
          <line x1="37" y1="10" x2="19" y2="28" stroke="#5b7089" stroke-width="2.4"/>
          <circle cx="18" cy="9" r="1.5" fill="#b54c5a"/><circle cx="38" cy="9" r="1.5" fill="#b54c5a"/>
        </svg>`;
      case 'domino':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="13" y="6" width="9" height="27" rx="2" fill="#253142" stroke="#6d9ec4" stroke-width="1.15"/>
          <circle cx="17.5" cy="13" r="1.45" fill="#cf7480"/><circle cx="17.5" cy="26" r="1.45" fill="#7cb0d6"/>
          <g transform="translate(34,20) rotate(14)">
            <rect x="-4.5" y="-13.5" width="9" height="27" rx="2" fill="#253142" stroke="#6d9ec4" stroke-width="1.15"/>
            <circle cx="0" cy="-6.5" r="1.45" fill="#cf7480"/><circle cx="0" cy="6.5" r="1.45" fill="#7cb0d6"/>
          </g>
        </svg>`;
      case 'ramp':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <g transform="translate(28,20) rotate(14)">
            <rect x="-23" y="-4.5" width="46" height="9" rx="2.5" fill="#2c3a4e" stroke="#6d9ec4" stroke-width="1.15"/>
            <line x1="-16" y1="0" x2="16" y2="0" stroke="#7cb0d6" stroke-width="1.3" opacity="0.65"/>
          </g>
        </svg>`;
      case 'seesaw':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <polygon points="28,19 20,34 36,34" fill="#253142" stroke="#6d9ec4" stroke-width="1.15"/>
          <g transform="translate(28,19) rotate(-11)">
            <rect x="-23" y="-3.5" width="46" height="7" rx="2" fill="#314157" stroke="#b54c5a" stroke-width="1.15"/>
            <circle cx="0" cy="0" r="2.9" fill="#7cb0d6"/>
          </g>
        </svg>`;
      case 'spinner':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <g transform="translate(28,20)">
            <rect x="-16" y="-3.5" width="32" height="7" rx="2" fill="#2d3c52" stroke="#6d9ec4" stroke-width="1.05"/>
            <rect x="-3.5" y="-16" width="7" height="32" rx="2" fill="#2d3c52" stroke="#b54c5a" stroke-width="1.05"/>
            <circle cx="0" cy="0" r="3.2" fill="#7cb0d6"/>
          </g>
        </svg>`;
      case 'spring':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <polyline points="20,30 15,25 25,20 15,15 20,12" fill="none" stroke="#cf7480" stroke-width="2.1" stroke-linejoin="round"/>
          <polyline points="36,30 31,25 41,20 31,15 36,12" fill="none" stroke="#cf7480" stroke-width="2.1" stroke-linejoin="round"/>
          <rect x="10" y="29" width="36" height="5.5" rx="2" fill="#253142" stroke="#6d9ec4" stroke-width="1.05"/>
          <rect x="11" y="7" width="34" height="7" rx="3" fill="#b54c5a"/>
        </svg>`;
      case 'conveyor':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="5" y="13" width="46" height="14" rx="7" fill="#182130" stroke="#6d9ec4" stroke-width="1.3"/>
          <circle cx="12" cy="20" r="4" fill="#5b6e85" stroke="#6d9ec4" stroke-width="1"/>
          <circle cx="44" cy="20" r="4" fill="#5b6e85" stroke="#6d9ec4" stroke-width="1"/>
          <polyline points="23,17 27,20 23,23" fill="none" stroke="#7cb0d6" stroke-width="1.7" stroke-linecap="round"/>
          <polyline points="31,17 35,20 31,23" fill="none" stroke="#7cb0d6" stroke-width="1.7" stroke-linecap="round"/>
        </svg>`;
      case 'gravity':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="15" y="4" width="26" height="28" rx="4" fill="rgba(95,150,191,0.16)" stroke="#6d9ec4" stroke-dasharray="4 3" stroke-width="1.15"/>
          <polyline points="22,24 28,18 34,24" fill="none" stroke="#7cb0d6" stroke-width="1.8" stroke-linecap="round"/>
          <polyline points="22,15 28,9 34,15" fill="none" stroke="#7cb0d6" stroke-width="1.8" stroke-linecap="round"/>
          <rect x="13" y="30" width="30" height="6" rx="2" fill="#253142" stroke="#6d9ec4" stroke-width="1.05"/>
        </svg>`;
      case 'magnet':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <circle cx="28" cy="20" r="16" fill="none" stroke="#6d9ec4" stroke-dasharray="3 3" stroke-width="1.15" opacity="0.65"/>
          <circle cx="28" cy="20" r="9.5" fill="#325b7d" stroke="#7cb0d6" stroke-width="1.8"/>
          <text x="28" y="24" text-anchor="middle" fill="#eaf1f8" font-size="11" font-weight="bold">N</text>
        </svg>`;
      case 'btn_once':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="13" y="13" width="30" height="8" rx="3" fill="#b54c5a"/>
          <rect x="8" y="19" width="40" height="11" rx="3" fill="#2a374b" stroke="#7b93ad" stroke-width="1.15"/>
          <circle cx="28" cy="31" r="3" fill="#7cb0d6"/>
        </svg>`;
      case 'btn_toggle':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="13" y="13" width="30" height="8" rx="3" fill="#5f96bf"/>
          <rect x="8" y="19" width="40" height="11" rx="3" fill="#2a374b" stroke="#7b93ad" stroke-width="1.15"/>
          <circle cx="28" cy="31" r="3" fill="#4da37e"/>
        </svg>`;
      case 'flag':
        return `<svg viewBox="0 0 56 40" width="52" height="36">
          <rect x="15" y="31" width="22" height="5" rx="2" fill="#263344" stroke="#b54c5a" stroke-width="1.1"/>
          <line x1="22" y1="31" x2="22" y2="7" stroke="#b9cadb" stroke-width="2.3" stroke-linecap="round"/>
          <polygon points="23,8 43,14 23,21" fill="#b54c5a"/>
          <circle cx="22" cy="6" r="2.1" fill="#b54c5a"/>
        </svg>`;
      default:
        return '';
    }
  }

  function hitTestItem(item, px, py, extraPad = 0) {
    const dx = px - item.x;
    const dy = py - item.y;
    const cos = Math.cos(-(item.angle || 0));
    const sin = Math.sin(-(item.angle || 0));
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    switch (item.type) {
      case 'ball':
        return Math.hypot(dx, dy) <= (item.radius || 18) + 8 + extraPad;
      case 'magnet':
        return Math.hypot(dx, dy) <= (item.radius || 22) + 10 + extraPad;
      case 'spinner': {
        const hs = (item.size || 96) / 2 + 6 + extraPad;
        return (Math.abs(lx) <= hs && Math.abs(ly) <= 14 + extraPad) || (Math.abs(ly) <= hs && Math.abs(lx) <= 14 + extraPad);
      }
      case 'seesaw':
        return (Math.abs(lx) <= item.width / 2 + 8 + extraPad && Math.abs(ly) <= item.height / 2 + 12 + extraPad) ||
          (Math.abs(dx) <= 22 + extraPad && dy >= 0 && dy <= 34 + extraPad);
      case 'flag':
        return Math.abs(dx - 8) <= 32 + extraPad && Math.abs(dy) <= (item.height || 82) / 2 + 8 + extraPad;
      default: {
        const hw = (item.width || 60) / 2 + 8 + extraPad;
        const hh = (item.height || 24) / 2 + 10 + extraPad;
        return Math.abs(lx) <= hw && Math.abs(ly) <= hh;
      }
    }
  }

  global.WorkshopParts = {
    PALETTE,
    BALL_MATERIALS,
    PART_CATEGORIES,
    PART_CATALOG,
    getCatalogItem,
    isWireSource,
    isWireTarget,
    isRopeAttachable,
    getWirePortPos,
    getItemBounds,
    createPhysicsForPart,
    drawPart,
    getPartIconSVG,
    hitTestItem,
    drawMetalBolt,
  };
})(window);
