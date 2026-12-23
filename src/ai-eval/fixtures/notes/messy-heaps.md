heaps lec 4
heap = complete binary tree, max heap parent >= child. stored in array!! left child 2i+1 right 2i+2 parent (i-1)/2
insert: add at end then bubble up O(log n)
exam closed book 1 cheatsheet
extractMax: swap root w/ last, remove last, bubble down. O(log n)
building heap is O(n) not O(n log n) bcos most nodes near bottom, rmb the proof
heapsort: build heap then extractMax n times. O(n log n) in place but NOT stabel
priority queue uses heap - dijkstra needs decreaseKey
Q: how to decreaseKey fast? need hash table to find idx, ask TA
min heap is just reversed
insert again: bubble up means swap w/ parent while bigger than parent
AVL can also do PQ but heap has better constant + no ptrs
[ ] do PS4 q2 heap merge
[x] watch rec 5
