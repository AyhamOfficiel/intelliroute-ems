# Acceptance Gates: Seam & Simulation Engine Corrections (`GATES.md`)

OWNS: contracts/schema.py, src/sim_engine.py, tests/test_contract.py, tests/test_routers.py

Scope: Resolution of fractional edge traversal stalls, hospital offload queuing delays, collision counter conflation, and router seam state compatibility.

- [x] G1: Canonical contract exports include BUMPER_TURNAROUND reason code and AMBULANCE_STATE_ALIASES dictionary
  CHECK: python3 -c "from contracts.schema import REASON_CODES, AMBULANCE_STATE_ALIASES; assert 'BUMPER_TURNAROUND' in REASON_CODES; assert AMBULANCE_STATE_ALIASES['TO_SCENE'] == 'DISPATCHED_TO_SCENE'; print('REASON_CODES_AND_ALIASES_VERIFIED')"
  EXPECT: REASON_CODES_AND_ALIASES_VERIFIED
  EVIDENCE: automatic-evidence=v1; definition-sha256=8398cede744a0ce602ba74fcdca11bd6d0786001e77c427713eb90b0b310879b; exit=0; EXPECT=matched; output-sha256=58d628aa3e7b17b8f92988788343704e505e95b97bc6a99234536fe6a912bf27; output-bytes=34; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries

- [x] G2: Fractional edge traversal completes across discrete ticks without link freezing
  CHECK: python3 -c "from src.sim_engine import advance_world, make_initial_snapshot; snap = make_initial_snapshot({'nodes': {'A': {'id': 'A'}, 'B': {'id': 'B'}}, 'adjacency': {'A': [{'to': 'B', 'edge_id': 'A->B', 'free_flow_time_s': 45.0}]}, 'hospitals': {}, 'stations': {'S1': {'node_id': 'A'}}}, ((), ())); snap['ambulances'][0]['state'] = 'DISPATCHED_TO_SCENE'; snap['ambulances'][0]['remaining_path'] = ['A', 'B']; snap = advance_world(snap, [], 30.0, ((), ()), [], {}); assert snap['ambulances'][0]['edge_traversal_remaining_s'] > 0.0; snap = advance_world(snap, [], 30.0, ((), ()), [], {}); assert snap['ambulances'][0]['current_node'] == 'B'; print('FRACTIONAL_MOVEMENT_VERIFIED')"
  EXPECT: FRACTIONAL_MOVEMENT_VERIFIED
  EVIDENCE: automatic-evidence=v1; definition-sha256=ebd01e1fbe20aa4279e3542bc0ea904b251ba6f54e8de339cb395a972278551d; exit=0; EXPECT=matched; output-sha256=7f2a53fecc762e56b9ec2d77c32463daf9893fead5b53a5b3f68632e018522cc; output-bytes=29; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries

- [x] G3: Hospital queue wait delays acute bay admission and postpones emergency bed tick
  CHECK: python3 -c "from src.sim_engine import advance_world, make_initial_snapshot; snap = make_initial_snapshot({'nodes': {'H': {'id': 'H'}}, 'adjacency': {'H': []}, 'hospitals': {'H1': {'id': 'H1', 'node_id': 'H', 'total_bays': 1, 'physical_occupied': 1, 'remaining_treatment_seconds': [60.0]}}, 'stations': {'S1': {'node_id': 'H'}}}, ((), ())); snap['ambulances'][0]['state'] = 'EN_ROUTE_TO_HOSPITAL'; snap['ambulances'][0]['target_hospital_id'] = 'H1'; snap['ambulances'][0]['remaining_path'] = ['H']; completed = []; snap = advance_world(snap, [], 30.0, ((), ()), completed, {}); assert len(completed) == 0; assert snap['ambulances'][0]['caused_er_overflow'] is True; print('ER_QUEUE_DELAY_VERIFIED')"
  EXPECT: ER_QUEUE_DELAY_VERIFIED
  EVIDENCE: automatic-evidence=v1; definition-sha256=3cf07fa3c12cea187643726a7b6359307ef3d25d4c4bad1c17d41b92323930ef; exit=0; EXPECT=matched; output-sha256=7c6198e7b645b73cae51ccc71dea9976d50a2b7dc3e1a4363ac9ea800198a5f2; output-bytes=24; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries

- [x] G4: Collision counters increment exclusively on BUMPER_TURNAROUND and ignore REROUTED_COLLAPSE
  CHECK: python3 -c "from src.sim_engine import advance_world, make_initial_snapshot; snap = make_initial_snapshot({'nodes': {'0': {'id': '0'}}, 'adjacency': {'0': []}, 'hospitals': {}, 'stations': {'S1': {'node_id': '0'}}}, ((), ())); snap['ambulances'][0]['state'] = 'DISPATCHED_TO_SCENE'; act1 = [{'ambulance_id': snap['ambulances'][0]['id'], 'action_type': 'REROUTE', 'reason_code': 'REROUTED_COLLAPSE', 'path_to_scene': ['0']}]; snap = advance_world(snap, act1, 30.0, ((), ()), [], {}); assert snap['ambulances'][0]['blocked_link_hits'] == 0; act2 = [{'ambulance_id': snap['ambulances'][0]['id'], 'action_type': 'REROUTE', 'reason_code': 'BUMPER_TURNAROUND', 'path_to_scene': ['0']}]; snap = advance_world(snap, act2, 30.0, ((), ()), [], {}); assert snap['ambulances'][0]['blocked_link_hits'] == 1; print('COLLISION_ACCOUNTING_VERIFIED')"
  EXPECT: COLLISION_ACCOUNTING_VERIFIED
  EVIDENCE: automatic-evidence=v1; definition-sha256=31d9836972f454ed88802a2749c0f96d20d9db1401e919c7e97bdaec950e2ba1; exit=0; EXPECT=matched; output-sha256=0c01ed1283d4b613f5ccac5f4746b31dc76500d66b3e78b1c5093beed45be23c; output-bytes=30; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries

- [x] G5: Seam snapshot projection delivers legacy ambulance states to baseline naive router without mutation
  CHECK: python3 -c "from src.sim_engine import adapt_snapshot_for_naive, make_initial_snapshot; from src.routers.naive_router import select_naive_dispatches; snap = make_initial_snapshot({'nodes': {'A': {'id': 'A'}, 'B': {'id': 'B'}}, 'adjacency': {'A': [{'to': 'B', 'edge_id': 'A->B', 'free_flow_time_s': 10.0}]}, 'hospitals': {}, 'stations': {'S1': {'node_id': 'A'}}}, ((), ())); snap['ambulances'][0]['state'] = 'DISPATCHED_TO_SCENE'; snap['ambulances'][0]['remaining_path'] = ['A', 'B']; p = adapt_snapshot_for_naive(snap); assert p['ambulances'][0]['state'] == 'TO_SCENE'; assert snap['ambulances'][0]['state'] == 'DISPATCHED_TO_SCENE'; print('SEAM_PROJECTION_VERIFIED')"
  EXPECT: SEAM_PROJECTION_VERIFIED
  EVIDENCE: automatic-evidence=v1; definition-sha256=9914d1cc0675842f1ccde45cd6bd92674b24d82f30f805b86430570f1f0cdcf6; exit=0; EXPECT=matched; output-sha256=a163c17682b226210078cb6e34d49089eea098c22812acc2a1d9a66a1424760c; output-bytes=25; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries

- [x] G6: Goldfish verification gate and comprehensive invariant test suite pass completely
  CHECK: python3 scripts/verify_goldfish_gate.py
  EXPECT: [GOLDFISH GATE: 100% PASS]
  EVIDENCE: automatic-evidence=v1; definition-sha256=fb5d47176f72b5df99cdbcdb400ee801280fe23829ed0c282f7f04596c3be106; exit=0; EXPECT=matched; output-sha256=c35821d4b288317bae269a5eceb815edd61f557d797149fe5a4a1b11f84a4cd9; output-bytes=368; shell=/bin/sh; cwd=/home/sabri/work/club; path=805cd7a0a8b2/32 entries
