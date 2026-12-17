export type UpgradeCategory10 =
  | 'boss_only_physics'
  | 'spinning_flight'
  | 'long_range_mobility'
  | 'pursuit_breakaway_ai'
  | 'acrobatic_spinning_skills'
  | 'vfx_brightness_balance'
  | 'illusion_orbital_vfx'
  | 'high_speed_camera'
  | 'boss_heavy_impact'
  | 'engine_stability_perf';

export interface UpgradeSpec100 {
  id: number;
  category: UpgradeCategory10;
  titleVi: string;
  detailVi: string;
  targetModule: string;
  verifiedByCheck: string;
}

/**
 * Calibrated runtime constants shared across Renderer, VFX, Combat, Movement, AI, and Bosses.
 * Every field directly governs live simulation physics, visuals, or AI behavior.
 */
export const ENGINE_TUNING_100 = {
  // 1. Boss-Only Impact Physics & Hero Poise
  heroesImmuneToHitPhysics: true,
  heroExternalKnockScale: 0,
  bossKnockbackMultiplier: 1.85,
  bossCritLaunchVy: 8.8,
  bossHeavyLaunchVy: 5.4,
  bossStaggerThresholdRatio: 0.04,
  monsterKnockbackMultiplier: 1.45,

  // 2. Skill VFX Brightness & Bloom Balance (~30% softer, richer saturation)
  bloomStrength: {
    initial: 0.24,
    high: 0.22,
    ultra: 0.27,
    cinematic: 0.30,
  },
  bloomRadius: {
    initial: 0.34,
    high: 0.32,
    ultra: 0.35,
    cinematic: 0.38,
  },
  bloomThreshold: {
    initial: 0.90,
    high: 0.90,
    ultra: 0.88,
    cinematic: 0.86,
  },
  vfxHdr: {
    energyCoreGain: 1.02,
    singularityGain: 1.35,
    energyCoreMaxAlpha: 0.68,
    orbitalOpacity: 0.52,
    plasmaBeamGain: 1.02,
    plasmaBeamWhiteMix: 0.28,
    plasmaBeamCoreOpacity: 0.58,
    magicCircleGain: 0.98,
    magicCircleMaxAlpha: 0.78,
    magicCircleWhiteMix: 0.42,
    energyDomeGain: 0.95,
    energyDomeMaxAlpha: 0.62,
    energyDomeWhiteMix: 0.28,
    pillarGain: 0.96,
    pillarCoreOpacity: 0.46,
    particleBaseGain: 0.32,
    particleLifeGain: 0.56,
    particleOpacity: 0.72,
    shockwaveOpacity: 0.56,
    slashArcOpacity: 0.62,
    beamStreakIntensity: 0.95,
    projectileStreakIntensity: 0.92,
    vortexOpacity: 0.54,
    dragonOpacity: 0.64,
    portalRingOpacity: 0.64,
  },

  // 3. High-Speed Locomotion & Spinning Ascents
  speedScaleGround: 1.28,
  speedScaleSprint: 1.32,
  speedScaleSuper: 1.42,
  speedScaleFlight: 1.42,
  flightClimbBoost: 1.38,
  spiralAscentSpinSpeed: 13.5,
  doubleJumpSpinRadians: Math.PI * 2,
  tripleJumpSpinRadians: Math.PI * 4,

  // 4. Autonomous Long-Range Breakaway & Pursuit AI
  breakawayMinIntervalSec: 4.8,
  breakawayMaxIntervalSec: 8.2,
  breakawayDurationMinSec: 2.1,
  breakawayDurationMaxSec: 3.4,
  breakawayTargetMinDist: 58,
  breakawayTargetMaxDist: 138,
  pursuitEngageMinDist: 18,
  pursuitWorldTravelDist: 44,
  pursuitTeleportDist: 36,

  // 5. High-Speed Camera Framing
  cameraMaxFovBoost: 18.5,
  cameraHighSpeedDistBoost: 3.2,
  cameraDuelFrameMaxDistSq: 3600, // 60m duel framing
} as const;

const CATEGORY_SEEDS: Array<{
  category: UpgradeCategory10;
  targetModule: string;
  verifiedByCheck: string;
  items: Array<[string, string]>;
}> = [
  {
    category: 'boss_only_physics',
    targetModule: 'GameEngine.ts / CombatSystem.ts',
    verifiedByCheck: 'hero_physics_immunity',
    items: [
      ['Miễn nhiễm đẩy lùi tuyệt đối cho Tướng', 'Tướng nhận sát thương nhưng vận tốc ngoại lực luôn giữ bằng 0'],
      ['Vô hiệu hóa HitStun ngắt chiêu cho Tướng', 'Đòn đánh trúng không làm gián đoạn di chuyển hoặc kỹ năng của Tướng'],
      ['Vô hiệu hóa Ragdoll lảo đảo trên Tướng', 'Tư thế active ragdoll trung tính khi giao tranh giữa các Tướng'],
      ['Loại bỏ cưỡng bức ngã/nằm đất của Tướng', 'Tướng không bị ép knockdown/get_up mất nhịp bay nhảy'],
      ['Loại bỏ làm chậm/choáng khóa di chuyển Tướng', 'Trạng thái hit giữ nguyên tốc độ di chuyển và bay tự do'],
      ['Bảo toàn khiên năng lượng phản hồi thị giác', 'Khiên vẫn gợn sóng khi chặn đòn mà không đẩy giật nhân vật'],
      ['Bảo toàn chỉ số máu, chí mạng và số sát thương bay', 'Vẫn tính toán khắc chế hệ phái, giáp, hút máu và số dame nổi'],
      ['Bảo toàn cơ chế Bất Tử hồi sinh tức thì', 'Hồi phục toàn phần kèm sóng xung kích vàng khi chạm ngưỡng an toàn'],
      ['Tướng giữ 100% quán tính bay khi trúng đòn trên không', 'Không bị rơi tự do mất kiểm soát khi đang không chiến'],
      ['Phân tách hoàn toàn luồng vật lý Tướng vs Boss', 'Chỉ Boss và quái vật áp dụng phản lực va chạm vật lý'],
    ],
  },
  {
    category: 'spinning_flight',
    targetModule: 'MovementEngine.ts / characterRig.ts',
    verifiedByCheck: 'spinning_flight_kinematics',
    items: [
      ['Cất cánh bay kèm xoay tròn xoắn ốc', 'Khi bật bay tự do tự động kích hoạt vòng xoay mượt lên bầu trời'],
      ['Tăng lực nâng và độ cao bay xoắn ốc', 'Spiral flight tạo lực đẩy đứng liên tục kết hợp lốc xoáy'],
      ['Nhảy kép xoay trục kép X + Y trên không', 'Double jump vừa lộn nhào vừa xoay tròn 360 độ đẹp mắt'],
      ['Nhảy ba tầng xoay 720 độ liên hoàn', 'Triple jump xoay hai vòng thân thể kèm vòng sáng khí động'],
      ['Tăng vận tốc leo cao khi ngự không', 'Tốc độ tăng độ cao khi bay vượt trội giúp bứt lên tầng mây nhanh'],
      ['Nghiêng cánh và thân theo góc cua tốc độ cao', 'Banking roll mượt theo vận tốc rẽ khi rượt đuổi góc hẹp'],
      ['Đuôi áo choàng & năng lượng chân phản lực động', 'Thruster kéo dài tỷ lệ thuận theo vận tốc bay xoắn'],
      ['Xoay tròn trên không Aerial Spin lực nâng cao', 'Đòn xoay không trung đẩy cao quỹ đạo và tạo tàn ảnh nối đuôi'],
      ['Chuyển tiếp mượt từ Wall Run sang Bay Xoắn', 'Bật tường kết nối thẳng vào quỹ đạo bay xoắn tốc độ cao'],
      ['Hạ cánh giữ nguyên đà chạy nước rút', 'Tiếp đất chuyển thẳng sang xung lực chạy không bị khựng bước'],
    ],
  },
  {
    category: 'long_range_mobility',
    targetModule: 'MovementCore.ts / MovementCatalog200.ts',
    verifiedByCheck: 'long_range_mobility_tuning',
    items: [
      ['Mở rộng tầm Thuấn Di lên 38–58m', 'Teleport Dash xuyên không gian khoảng cách xa vượt địa hình'],
      ['Tăng tầm Du Hành Lục Địa lên 260m', 'World Travel phóng đi siêu tốc nối liền các chiến khu'],
      ['Tăng xung lực Lướt Sét Siêu Tốc', 'Lightning Dash vươn xa hơn với chuỗi tàn ảnh dày đặc'],
      ['Kéo dài tầm Móc Kéo Tốc Độ lên 75m', 'Grappling Hook bắt mục tiêu hoặc vách đá từ khoảng cách xa'],
      ['Tăng tốc độ chạy nền và chạy nước rút toàn hệ', '10 archetype di chuyển đều được nâng tốc độ cơ sở và tối đa'],
      ['Tăng tốc độ bay toàn diện 42%', 'Free flight và Aerial chase đạt vận tốc xuyên bản đồ'],
      ['Giảm hồi chiêu các kỹ năng cơ động đường dài', 'Chuỗi lướt, nhảy, bay xoắn hồi nhanh hơn để nối combo liên tục'],
      ['Mở rộng phạm vi Khóa Truy Đuổi lên 160m', 'Hunter Pursuit nhận diện và bám sát đối thủ chạy xa'],
      ['Tăng chiều cao Siêu Nhảy & Bật Tường', 'Super Jump phóng vọt qua tháp đá và cầu pha lê dễ dàng'],
      ['Nâng trần độ cao chiến đấu lên 185m', 'Không gian bầu trời rộng mở cho các pha không chiến tầm cao'],
    ],
  },
  {
    category: 'pursuit_breakaway_ai',
    targetModule: 'AIController.ts / CombatSystem.ts',
    verifiedByCheck: 'long_range_pursuit_loop',
    items: [
      ['Chu kỳ Tự Tách Đàn / Phóng Ra Xa (Breakaway)', 'AI chủ động bứt tốc thoát ly 58–138m sau mỗi đợt áp sát'],
      ['Mở Khóa Truy Sát Tốc Độ Cao (Hunter Pursuit)', 'Khi mục tiêu phóng đi xa, đối thủ lập tức bật siêu tốc đuổi theo'],
      ['Kết hợp Hậu Không Phiên với Bay Xoắn khi bứt phá', 'Lộn ngược phóng kiếm khí rồi xoay tròn bay vọt ra xa'],
      ['Thuấn Di Bắt Bài khi khoảng cách vượt 36m', 'Kẻ truy đuổi dùng Teleport hoặc World Travel cắt góc đón đầu'],
      ['Đuổi Theo Trên Không đồng bộ độ cao 3D', 'AI chủ động bay lên cao hoặc bổ nhào bám sát mục tiêu đang bay'],
      ['Giữ khoảng trống thoát biên đấu trường thông minh', 'Hướng bứt phá tự né rìa bản đồ để không bị kẹt góc'],
      ['Đổi nhịp giao chiến Cận Chiến ↔ Rượt Đuổi tự nhiên', 'Luân phiên giữa giao tranh gần và rượt đuổi xuyên bản đồ'],
      ['Tích hợp Du Hành Bản Đồ vào AI chiến đấu', 'Tướng AI sử dụng World Travel khi rượt đuổi mục tiêu ở xa'],
      ['Nới rộng tầm phát hiện và khóa mục tiêu Boss', 'Boss giữ truy đuổi tầm xa mượt hơn khi tướng di chuyển rộng'],
      ['Loại bỏ vòng lặp đứng quay quanh 6m đơn điệu', 'Đa dạng hóa quỹ đạo áp sát, né tránh và bứt tốc tầm xa'],
    ],
  },
  {
    category: 'acrobatic_spinning_skills',
    targetModule: 'characterRig.ts / CombatSystem.ts',
    verifiedByCheck: 'spinning_skill_choreography',
    items: [
      ['Kỹ năng Cast lơ lửng xoay vòng tụ khí', 'Tướng nâng người khỏi mặt đất và xoay tụ năng lượng ma pháp'],
      ['Chiêu Skill xoay 720 độ lốc xoáy', 'Vừa thi triển kỹ năng vừa quay hai vòng thân thể đầy uy lực'],
      ['Biến hình Transform bay lơ lửng xoay sáng', 'Thân thể nâng cao xoay tròn khi bùng nổ hào quang tiến hóa'],
      ['Chém nặng Attack3 & Heavy Slash xoay đà 360 độ', 'Cú chém kết hợp xoay hông và bật nhẹ tạo lực vung rộng'],
      ['Xoay tròn Trượng & Cung khi phóng chiêu tầm xa', 'Pháp sư và Xạ thủ xoay người lướt né khi xuất chiêu'],
      ['Vòng sáng Orbital quay quanh người khi ra chiêu', 'Kèm các vòng năng lượng xoay ngược chiều quanh thân tướng'],
      ['Song kiếm khí chữ X cắt chéo khi xuất đòn', 'Hai vệt trăng lưỡi liềm lệch góc tạo hiệu ứng chém ảo diệu'],
      ['Chuỗi tàn ảnh Ghost nối đuôi trong lúc tung chiêu', 'Sinh tàn ảnh liên hoàn theo quỹ đạo xoay của tướng'],
      ['Bật nhảy nhẹ khi tung chiêu không kích & tuyệt kỹ', 'Tăng cảm giác phi thân và linh hoạt khi xuất chiêu lớn'],
      ['Đồng bộ xoay vũ khí quanh cổ tay & quỹ đạo vung', 'WeaponSocket xoay tròn mượt theo nhịp phi binh và múa thương'],
    ],
  },
  {
    category: 'vfx_brightness_balance',
    targetModule: 'renderer.ts / SkillVFXManager.ts / vfx.ts',
    verifiedByCheck: 'calibrated_vfx_brightness',
    items: [
      ['Giảm cường độ UnrealBloomPass ở mọi mức đồ họa', 'Hạn chế lóa trắng màn hình khi nhiều tuyệt kỹ nổ cùng lúc'],
      ['Nâng ngưỡng Bloom Threshold lên 0.86–0.90', 'Chỉ lõi năng lượng thực sự mới phát sáng nhẹ tinh tế'],
      ['Giảm hệ số HDR EnergyCore từ 1.55 xuống 1.02', 'Giữ nguyên màu nguyên tố đậm nét thay vì cháy trắng'],
      ['Giảm độ sáng và độ đục PlasmaBeam', 'Tia chưởng sắc nét, nhìn rõ họa tiết xoắn bên trong'],
      ['Cân bằng độ sáng Vòng Ma Pháp (MagicCircle)', 'Giảm alpha và white-mix để thấy rõ hoa văn cổ ngữ'],
      ['Làm dịu EnergyDome & ElementalPillar', 'Vòm nổ và cột nguyên tố trong trẻo, không che khuất nhân vật'],
      ['Giảm độ chói hạt Particle Burst & Charge', 'Hạt năng lượng sắc màu rõ ràng, không cộng dồn quá sáng'],
      ['Cân bằng độ mờ Shockwave & SlashArc', 'Sóng xung kích và kiếm khí dịu mắt trong giao tranh đông'],
      ['Làm dịu tia BeamStreak & Đuôi Đạn', 'Tia nối và vệt đạn giữ độ tương phản tốt trên mọi nền trời'],
      ['Giảm độ gắt Vortex, Rồng Trời & Cổng Không Gian', 'Hiệu ứng triệu hồi hoành tráng mà vẫn rõ chuyển động tướng'],
    ],
  },
  {
    category: 'illusion_orbital_vfx',
    targetModule: 'SkillVFXManager.ts / CombatSystem.ts',
    verifiedByCheck: 'spinning_skill_choreography',
    items: [
      ['Vòng quỹ đạo xoay đa trục bám quanh điểm nổ', 'Ba vòng torus xoay nghịch chiều tạo chiều sâu 3D'],
      ['Cầu năng lượng xoắn Fresnel sắc màu nguyên tố', 'Tách biệt rõ lõi năng lượng và viền nguyên tố'],
      ['Kiếm khí xoay vòng theo hướng xuất chiêu', 'Tăng tính nghệ thuật cho các chiêu kiếm và đao'],
      ['Tàn ảnh lướt siêu tốc có màu theo hệ phái', 'Mỗi hệ phái để lại bóng ảnh mang màu sắc đặc trưng'],
      ['Hiệu ứng hút khí tụ tâm trước khi bùng nổ', 'Các hạt xoay xoắn hút vào tay tướng trước lúc phát chiêu'],
      ['Lốc xoáy 6 tầng xoay tầng lớp trên không', 'Vortex xoay đa tầng khi bay xoắn ốc hoặc dùng chiêu bão'],
      ['Cổng không gian xoay kép khi Thuấn Di', 'Mở cổng ở cả điểm đi và điểm đến khi dịch chuyển xa'],
      ['Rồng & Phượng Hoàng uốn lượn theo đường cong 3D', 'Đầu rồng hướng mục tiêu cùng cánh đập nhịp nhàng'],
      ['Nứt mặt đất dung nham dịu mắt giữ chi tiết', 'Vết nứt địa hình nổi bật mà không lóa sáng'],
      ['Gợn sóng mặt nước phản hồi khi bay là mặt sông', 'Tạo vòng sóng nước liên tiếp khi lướt trên sông'],
    ],
  },
  {
    category: 'high_speed_camera',
    targetModule: 'GameEngine.ts',
    verifiedByCheck: 'high_speed_camera_framing',
    items: [
      ['Tự động tăng góc nhìn FOV khi đạt tốc độ siêu thanh', 'FOV mở rộng mượt khi tướng tăng tốc bứt phá'],
      ['Lùi khoảng cách camera khi rượt đuổi và bay xoắn', 'Bao quát trọn quỹ đạo bay và đường kiếm dài'],
      ['Mở rộng tầm khung hình song đấu lên 60m', 'Vẫn giữ góc nhìn kịch tính khi hai đối thủ vừa tách xa'],
      ['Tăng tốc độ bám theo vị trí khi dịch chuyển & lao nhanh', 'Camera không bị tụt hậu khi tướng phóng 50m/s'],
      ['Chống xuyên địa hình bằng 4 điểm dò cao độ', 'Đảm bảo camera luôn lướt trên đồi núi khi đuổi tốc độ cao'],
      ['Cắt cảnh mượt khi chuyển tâm điểm giữa các chiến khu', 'Chuyển vùng đại lục tức thì không gây chóng mặt'],
      ['Rung camera tinh tế khi Boss chịu đòn chí mạng', 'Tăng trọng lượng đòn đánh trúng Boss khổng lồ'],
      ['Góc nghiêng chiến đấu động theo pha xoay chiêu', 'Tôn vinh các pha lộn nhào và chém vòng 360 độ'],
      ['Theo dõi mượt cả mục tiêu đang bay cao 40m+', 'Giữ tâm nhìn ổn định trong các trận không chiến'],
      ['Hỗ trợ mượt 10 luồng camera đa màn hình cùng lúc', 'Cả 10 khung hình đều bám sát các pha rượt đuổi nóng nhất'],
    ],
  },
  {
    category: 'boss_heavy_impact',
    targetModule: 'enemies.ts / BossRig.ts / MonsterInvasion.ts',
    verifiedByCheck: 'boss_physics_impact',
    items: [
      ['Boss nhận lực đẩy lùi vật lý theo khối lượng riêng', 'Đòn đánh đẩy Boss trượt lùi thực tế kèm bụi đất'],
      ['Boss nảy bật lên không khi trúng đòn hất tung/chí mạng', 'Tích hợp vận tốc đứng velY và trọng lực rơi nện đất'],
      ['Lò xo vật lý thân Boss giật ngửa & nghiêng vai', 'BossRig phản hồi pitch, roll và xoắn thân khi bị chém'],
      ['Kích hoạt trạng thái Hit Reaction & Stagger cho Boss', 'Đòn chí mạng làm Boss khựng giật và ngửa đầu phản ứng'],
      ['Rơi đập đất tạo sóng xung kích & rung chấn', 'Boss bị hất lên khi rơi chạm đất nổ bụi đá'],
      ['Quái Xâm Lăng & Boss Cổ Đại nhận đẩy lùi & hất tung mạnh', 'InvasionMonster phản ứng rõ rệt với knockback và airborne'],
      ['Tia lửa & bụi trượt dưới chân Boss khi bị đẩy mạnh', 'Tăng cảm giác lực va chạm lên cơ thể khổng lồ'],
      ['Biến hình Phase 2 & Phase 3 bùng nổ chấn động', 'Boss thức tỉnh phóng đại kích thước và đẩy sóng xung kích'],
      ['Mở rộng tầm truy đuổi của Boss khi tướng kiting xa', 'Boss bám sát chiến trường tốt hơn với người chơi cơ động'],
      ['Âm thanh gầm đau & rung chuyển đồng bộ đòn nặng', 'Kích hoạt thoại Boss bị thương nặng và rung mặt đất'],
    ],
  },
  {
    category: 'engine_stability_perf',
    targetModule: 'SpatialHashGrid.ts / VerificationSuite.ts',
    verifiedByCheck: 'catalog_and_engine_integrity',
    items: [
      ['Tái sử dụng bộ nhớ TargetPool & Temp Vectors zero-GC', 'Không cấp phát rác bộ nhớ trong vòng lặp 60fps'],
      ['Băm không gian O(1) cho va chạm hàng nghìn thực thể', 'SpatialHashGrid xử lý tách thân nhân vật siêu nhanh'],
      ['Giới hạn tốc độ an toàn tránh xuyên hầm địa hình', 'Clamp delta time và vận tốc va chạm ổn định'],
      ['Giữ vững quỹ hạt động theo FPS thực tế', 'SkillVFXBudgetManager tự động cân bằng khi đại chiến đông'],
      ['Bảo toàn 15 Hệ Phái & 5.000 Tướng huyền thoại', 'Không làm mất dữ liệu hay chỉ số nhân vật gốc'],
      ['Bảo toàn 100 Boss hữu cơ 0 BoxGeometry', 'Toàn bộ mô hình Boss giữ nguyên cấu trúc hữu cơ'],
      ['Bảo toàn 220+ Kỹ Năng & 200+ Thần Hành Di Chuyển', 'Đầy đủ kỹ năng chiến đấu và di chuyển liên hoàn'],
      ['Bảo toàn 1.000 Kịch Bản Chiến Trận & 10 Đại Lục', 'Toàn bộ chế độ chiến trường hoạt động bình thường'],
      ['Đồng bộ hóa âm thanh không gian 3D & bình luận AI', 'Đảm bảo tiếng gió, tiếng va chạm và bình luận khớp hình'],
      ['Bộ kiểm định tự động 100 nâng cấp trong VerificationSuite', 'Xác thực tự động toàn bộ cơ chế Boss/Tướng/VFX/AI'],
    ],
  },
];

export const UPGRADES_100_CATALOG: UpgradeSpec100[] = (() => {
  const list: UpgradeSpec100[] = [];
  let seq = 1;
  for (const group of CATEGORY_SEEDS) {
    for (const [titleVi, detailVi] of group.items) {
      list.push({
        id: seq++,
        category: group.category,
        titleVi,
        detailVi,
        targetModule: group.targetModule,
        verifiedByCheck: group.verifiedByCheck,
      });
    }
  }
  return list;
})();
